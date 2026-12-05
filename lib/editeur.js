// Éditeur de schéma : déplacer, créer, modifier, relier et supprimer des composants, avec annulation.
// Le travail en cours est un « brouillon » gardé dans l'onglet (sessionStorage) jusqu'à l'enregistrement :
// sur le serveur (nouvelle version du diagramme) ou, sans serveur, dans le navigateur pour un projet importé.
(function () {
  'use strict';
  const CLE = 'atlas.brouillon.', CLE_LOCAL = 'atlas.projets.v1';
  const STATUTS = [['', 'ouvert'], ['a-confirmer', 'à confirmer'], ['demande', 'demandé'], ['a-definir', 'à définir'], ['optionnel', 'optionnel'], ['repli', 'repli'], ['prevu', 'prévu'], ['ferme', 'fermé']];
  const propre = p => JSON.parse(JSON.stringify(p, (k, v) => k.startsWith('_') || typeof v === 'function' ? undefined : v));
  const SOURCES = new Map();   // slug → { contenu, meta } : ce qui est enregistré
  const PILES = new Map();     // slug → { annuler: [], refaire: [] }
  let styleMis = false;
  let physSel = null;         // serveur ou pare-feu sélectionné dans la vue physique
  let scnEdition = null;      // clé de la simulation en cours de modification
  let etapeActive = 0;        // étape qui reçoit les clics faits sur le schéma
  let outil = 'selection';    // outil du rail : selection, carte ou lien
  let sourceLien = null;      // outil Lien : carte de départ déjà choisie
  let clavierMis = false;
  const PALETTE = [['var(--internet)', 'Bleu gris'], ['var(--edge)', 'Bleu'], ['var(--app)', 'Vert sarcelle'], ['var(--data)', 'Vert'], ['var(--ad)', 'Gris'], ['var(--accent)', 'Ocre'], ['var(--fw)', 'Rouge'], ['#7b5ea7', 'Violet'], ['#b0703c', 'Brun'], ['#3c8fa3', 'Turquoise']];

  function h(balise, attrs, ...enfants) {
    const e = document.createElement(balise);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k in e && k !== 'list') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of enfants.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const STYLE = `
  .eform{display:grid;gap:9px;margin-top:14px;padding-top:14px;border-top:1px dashed var(--line)}
  .eform h3{margin:0;font:600 11px var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
  .eform label{display:grid;gap:3px;font-size:12px;color:var(--muted)}
  .eform input,.eform select,.eform textarea{font:13px 'IBM Plex Sans',sans-serif;padding:7px 9px;border-radius:7px;border:1px solid var(--line);background:var(--bg);color:var(--text);width:100%;box-sizing:border-box}
  .eform textarea{min-height:54px;resize:vertical}.eform .rang{display:flex;flex-wrap:wrap;gap:6px}
  .eform input:focus-visible,.eform select:focus-visible,.eform textarea:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
  .esec{border:1px solid var(--line);border-radius:10px;background:var(--surface)}
  .esec>summary{display:flex;align-items:center;gap:8px;padding:9px 12px;cursor:pointer;list-style:none;font:600 12px var(--f-ui);color:var(--text);border-radius:10px}
  .esec>summary::-webkit-details-marker{display:none}.esec>summary::before{content:'▸';color:var(--muted);font-size:11px;width:10px}.esec[open]>summary::before{content:'▾'}
  .esec>summary:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  .esec .resume{margin-left:auto;font-weight:400;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:62%}.esec[open] .resume{display:none}
  .esec .ecorps{display:grid;gap:9px;padding:4px 12px 12px}
  .eseg{border:0;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:6px}.eseg legend{font-size:12px;color:var(--muted);padding:0;margin-bottom:4px}
  .eseg label{display:inline-flex;position:relative}.eseg input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}
  .eseg span{display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border:1px solid var(--line2);border-radius:999px;font-size:12px;color:var(--text);background:var(--surface)}
  .eseg input:checked+span{border-color:var(--primary);background:var(--primary-soft);color:var(--primary);font-weight:600}.eseg input:checked+span::before{content:'✓'}
  .eseg input:focus-visible+span{outline:2px solid var(--primary);outline-offset:2px}
  .eports{display:grid;grid-template-columns:repeat(auto-fill,minmax(30px,1fr));gap:5px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}
  .eport{display:grid;justify-items:center;align-content:center;height:34px;border:1.5px dashed var(--line2);border-radius:5px;font-size:11px;line-height:1;color:var(--muted)}
  .eport.pris{border-style:solid;border-color:var(--text);background:var(--surface2);color:var(--text)}.eport small{font:9px var(--f-mono)}
  .eliens{display:grid;gap:4px}.eliens button{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:left;font:12px var(--f-ui);padding:6px 9px;border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--text);cursor:pointer}
  .eliens button:hover{background:var(--surface2)}.eliens button small{font:11px var(--f-mono);color:var(--muted)}
  .ebloc.active{border-color:var(--primary);box-shadow:0 0 0 2px var(--primary-soft)}.ebloc .tool[aria-pressed="true"]{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
  .epuce.alerte{border-color:var(--danger)}
  .renomme{position:absolute;z-index:6;font:600 13px var(--f-ui);text-align:center;padding:2px 6px;border:2px solid var(--primary);border-radius:8px;background:var(--surface);color:var(--text);box-shadow:var(--ombre)}
  .eform .err{color:var(--fw);font-size:12px;white-space:pre-wrap}
  .tool.danger{color:var(--fw)}
  .etat-edition{align-self:center}
  .rail .tool[aria-pressed="true"]{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
  .rail .tool svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .rail .tool{position:relative}.rail .tool .touche{position:absolute;right:3px;bottom:2px;font:600 9px var(--f-mono,monospace);opacity:.75}
  .aide-edition{position:sticky;left:0;bottom:8px;z-index:5;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;width:fit-content;max-width:calc(100% - 16px);margin:8px auto 0;padding:7px 12px;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--ombre);font:12px var(--f-ui);color:var(--muted)}
  .aide-edition[hidden]{display:none}.aide-edition b{color:var(--text);font-weight:600}
  body[data-outil="carte"] #svg{cursor:crosshair}body[data-outil="lien"] #svg .node{cursor:pointer}
  #svg .node.source-lien rect.box{stroke:var(--primary);stroke-width:3;stroke-dasharray:6 3}
  .dlg-fin{border:1px solid var(--line);border-radius:14px;padding:20px;background:var(--surface);color:var(--text);width:min(440px,92vw);font-family:var(--f-ui)}
  .dlg-fin::backdrop{background:rgba(10,17,30,.45)}.dlg-fin h2{font:600 17px var(--f-ui);margin:0 0 6px}.dlg-fin p{margin:0 0 16px;font-size:13px;color:var(--muted)}
  .dlg-fin .choix{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}.dlg-fin .tool{font-size:13px;padding:8px 12px}
  @media print{.aide-edition,.rail{display:none!important}}
  .node.editable{cursor:grab}
  .ebloc{display:grid;gap:6px;padding:9px;border:1px solid var(--line);border-radius:9px;background:var(--bg2)}
  .ebloc .tete{display:flex;align-items:center;gap:6px;font:600 12px var(--f-ui);color:var(--muted)}.ebloc .tete .pousse{flex:1}
  .epuce{display:inline-flex;align-items:center;gap:4px;font:11px 'JetBrains Mono',monospace;border:1px solid var(--line);border-radius:999px;padding:2px 4px 2px 9px;background:var(--bg)}
  .epuce button,.emini{font:inherit;border:1px solid var(--line);background:var(--bg2);color:var(--text);border-radius:6px;cursor:pointer;padding:1px 6px}
  .emini:disabled{opacity:.4;cursor:default}`;

  // ---------- Brouillons ----------
  const racineDe = P => P._parent || P.slug;
  function lireBrouillon(slug) { try { const b = JSON.parse(sessionStorage.getItem(CLE + slug) || 'null'); return b && b.contenu ? b : null; } catch (x) { return null; } }
  function ecrireBrouillon(slug, b) { try { sessionStorage.setItem(CLE + slug, JSON.stringify(b)); } catch (x) { alert('Brouillon trop volumineux pour être gardé dans cet onglet : enregistrez maintenant.'); } }
  const pile = slug => { if (!PILES.has(slug)) PILES.set(slug, { annuler: [], refaire: [] }); return PILES.get(slug); };
  const cibleDe = (P, contenu) => P._zone ? (contenu.zooms && contenu.zooms[P._zone]) : contenu;

  function peutModifier(P) {
    const s = SOURCES.get(racineDe(P));
    if (!s) return false;
    return window.AtlasServeur ? !!window.AtlasServeur.peutEcrire : !!s.meta._local;
  }
  const actif = P => peutModifier(P) && !!lireBrouillon(racineDe(P));

  // ---------- Lancement du moteur avec les brouillons en cours ----------
  function lancer() {
    SOURCES.clear();
    (window.PROJETS || []).forEach(p => SOURCES.set(p.slug, { contenu: propre(p), meta: { _local: p._local, _serveur: p._serveur } }));
    relancer();
  }
  function relancer() {
    window.PROJETS = [...SOURCES].map(([slug, s]) => { const b = lireBrouillon(slug); return Object.assign(propre(b ? b.contenu : s.contenu), { slug }, s.meta); });
    const y = window.scrollY, pb = document.getElementById('panelBox'), py = pb ? pb.scrollTop : 0;
    const phys = window.__arch && window.__arch.ST && window.__arch.ST.tab === 'merged' && window.__arch.ST.av === 'phy' ? physSel : null;
    window.demarrerAtlas();
    poserOutils();
    // Vue physique : on retrouve le serveur ou le pare-feu qui était sélectionné.
    if (phys && window.__arch && window.__arch.ST.tab === 'merged' && window.__arch.ST.av === 'phy') window.__arch.choisirPhys(phys);
    // La page est reconstruite : on retrouve l'endroit où l'on était.
    const pb2 = document.getElementById('panelBox'); if (pb2) pb2.scrollTop = py;
    window.scrollTo(0, y);
  }
  const courant = () => window.__arch && window.__arch.P;

  // Applique une modification au brouillon du diagramme affiché, puis redessine.
  // Si personne n'a cliqué « Modifier », le brouillon est créé ici : le premier geste ouvre le mode modification.
  // Chaque modification ou annulation ouvre un nouveau « tour » : un retour de focus demandé au tour d'avant est abandonné.
  let tourFocus = 0;
  function modifier(fn, { redessiner = true } = {}) {
    tourFocus++;
    const P = courant(), slug = racineDe(P);
    if (!peutModifier(P)) return;
    let b = lireBrouillon(slug), nouveau = false;
    if (!b) { b = { contenu: propre(SOURCES.get(slug).contenu), modifie: false }; PILES.delete(slug); nouveau = true; }
    const avant = JSON.stringify(b.contenu), piles = pile(slug);
    const c = cibleDe(P, b.contenu);
    if (!c) return;
    fn(c, b.contenu);
    if (JSON.stringify(b.contenu) === avant) return;
    piles.annuler.push(avant); if (piles.annuler.length > 60) piles.annuler.shift();
    piles.refaire.length = 0;
    b.modifie = true; b.n = (b.n || 0) + 1;
    ecrireBrouillon(slug, b);
    if (redessiner || nouveau) relancer(); else poserOutils();
  }
  function rejouer(sens) {
    tourFocus++;
    const P = courant(), slug = racineDe(P), b = lireBrouillon(slug), piles = pile(slug);
    const [de, vers] = sens === 'annuler' ? [piles.annuler, piles.refaire] : [piles.refaire, piles.annuler];
    if (!b || !de.length) return;
    vers.push(JSON.stringify(b.contenu));
    b.contenu = JSON.parse(de.pop()); b.n = Math.max(0, (b.n || 0) + (sens === 'annuler' ? -1 : 1)); b.modifie = b.n > 0;
    ecrireBrouillon(slug, b);
    relancer();
  }
  const selectionner = sel => { const P = courant(); history.replaceState(null, '', '#' + P.slug + '/flux' + (sel ? '?sel=' + encodeURIComponent(sel) : '')); };

  function commencer() {
    const P = courant(), slug = racineDe(P);
    ecrireBrouillon(slug, { contenu: SOURCES.get(slug).contenu, modifie: false });
    PILES.delete(slug);
    relancer();
  }
  function abandonner() {
    const slug = racineDe(courant());
    sessionStorage.removeItem(CLE + slug); PILES.delete(slug); outil = 'selection'; sourceLien = null;
    relancer();
  }
  // « Terminer » : s'il reste des modifications, on demande quoi en faire. Rien n'est perdu sans un choix explicite.
  function quitter() {
    const b = lireBrouillon(racineDe(courant()));
    if (!b || !b.modifie) { abandonner(); return; }
    const n = b.n || 1, texte = n > 1 ? n + ' modifications ne sont pas enregistrées.' : 'Une modification n’est pas enregistrée.';
    const d = h('dialog', { class: 'dlg-fin', id: 'dlgTerminer', 'aria-labelledby': 'dlgTerminerTitre' },
      h('h2', { id: 'dlgTerminerTitre' }, 'Terminer la modification ?'),
      h('p', null, texte + ' Que voulez-vous en faire ?'),
      h('div', { class: 'choix' },
        h('button', { class: 'tool', type: 'button', id: 'finAnnuler', onclick: () => d.close() }, 'Continuer à modifier'),
        h('button', { class: 'tool danger', type: 'button', id: 'finAbandonner', onclick: () => { d.close(); abandonner(); } }, 'Abandonner les modifications'),
        h('button', { class: 'tool pri', type: 'button', id: 'finEnregistrer', autofocus: true, onclick: () => { d.close(); enregistrer(true); } }, 'Enregistrer une version')));
    d.addEventListener('close', () => { d.remove(); const t = document.getElementById('btnQuitterEdition'); if (t) t.focus(); });
    document.body.appendChild(d);
    d.showModal();
  }
  // Enregistre une version. On reste en mode modification, sauf si l'on vient de « Terminer ».
  async function enregistrer(puisQuitter) {
    const P = courant(), slug = racineDe(P), b = lireBrouillon(slug), s = SOURCES.get(slug);
    if (!b) return;
    const R = window.ArchRegles, essai = Object.assign(propre(b.contenu), { slug: 'diagramme' });
    const erreurs = [...R.controler(essai, { corriger: false }).erreurs];
    R.deplier(Object.assign(propre(b.contenu), { slug: 'diagramme' })).forEach(z => erreurs.push(...R.controler(z, { corriger: false }).erreurs));
    if (erreurs.length) { alert('Enregistrement impossible : le schéma contient des incohérences.\n· ' + erreurs.slice(0, 8).join('\n· ')); return; }
    try {
      if (window.AtlasServeur) {
        const commentaire = prompt('Commentaire de cette version (facultatif) :', '');
        if (commentaire === null) return;
        const d = await window.AtlasServeur.enregistrer(slug, b.contenu, commentaire);
        if (s.meta._serveur) s.meta._serveur.version = d.version;
      } else {
        const l = JSON.parse(localStorage.getItem(CLE_LOCAL) || '[]');
        const i = l.findIndex(p => p.slug === slug);
        if (i < 0) throw new Error('Projet introuvable dans ce navigateur.');
        l[i] = Object.assign(propre(b.contenu), { slug });
        localStorage.setItem(CLE_LOCAL, JSON.stringify(l));
      }
    } catch (x) {
      alert('Enregistrement impossible.\n' + x.message + (x.statut === 409 ? '\nVos modifications restent dans cet onglet. Exportez-les avec « JSON » avant de recharger la page si vous voulez les garder.' : ''));
      return;
    }
    s.contenu = propre(b.contenu);
    PILES.delete(slug);
    if (puisQuitter === true) { sessionStorage.removeItem(CLE + slug); outil = 'selection'; sourceLien = null; }
    else ecrireBrouillon(slug, { contenu: s.contenu, modifie: false, n: 0 });
    relancer();
    annoncer(puisQuitter === true ? 'Version enregistrée. Mode modification quitté.' : 'Version enregistrée.');
  }
  const annoncer = t => { const l = document.getElementById('live'); if (l) l.textContent = t; };

  // ---------- Opérations sur le schéma ----------
  const cleDe = e => e.s + '>' + e.t;
  function oublierFlux(c, cles) {
    Object.values(c.SCN || {}).forEach(sc => (sc.steps || []).forEach(st => { st.e = (st.e || []).filter(k => !cles.includes(k)); }));
  }
  function retirerNoeud(c, id) {
    const cles = (c.E || []).filter(e => e.s === id || e.t === id).map(cleDe);
    c.N = c.N.filter(n => n.id !== id);
    c.E = c.E.filter(e => e.s !== id && e.t !== id);
    if (c.D) delete c.D[id];
    (c.ARCH || []).forEach(L => (L.groups || []).forEach(g => { g.ids = g.ids.filter(i => i !== id); }));
    oublierFlux(c, cles);
    if (c.zooms) delete c.zooms[id];
    if (c.voisins) delete c.voisins[id];
  }
  // Vue Architecture logique : range le composant dans le premier groupe de sa couche.
  function rangerDansArch(c, id, t) {
    (c.ARCH || []).forEach(L => (L.groups || []).forEach(g => { g.ids = g.ids.filter(i => i !== id); }));
    const L = (c.ARCH || []).find(L => L.tier === t);
    if (!L) return;
    L.groups = L.groups && L.groups.length ? L.groups : [{ n: 'Composants', ids: [] }];
    L.groups[0].ids.push(id);
  }
  function ajouterNoeud() {
    let nouveau = null;
    modifier(c => {
      const t = Object.keys(c.TIER)[0];
      if (!t) return;
      let k = 1; while (c.N.some(n => n.id === 'N' + k)) k++;
      const bande = (c.BANDS || []).find(b => b.t === t);
      const y = bande ? Math.round((bande.y0 + bande.y1) / 20) * 10 : 60;
      let x = 110; const libre = x => !c.N.some(n => Math.abs(n.y - y) < 60 && Math.abs(n.x - x) < 180);
      while (!libre(x) && x < (c.view ? c.view.w : 1240) - 110) x += 190;
      nouveau = 'N' + k;
      c.N.push({ id: nouveau, l: 'Nouveau composant', s: 'à décrire', t, x, y, w: 170 });
      c.D = c.D || {}; c.D[nouveau] = { role: '', flux: '', note: '' };
      rangerDansArch(c, nouveau, t);
      selectionner(nouveau);
    });
  }

  // ---------- Barre d'outils ----------
  function poserOutils() {
    if (!styleMis) { document.head.appendChild(h('style', null, STYLE)); styleMis = true; }
    const zone = document.getElementById('outilsEdition'), P = courant();
    if (!zone || !P) return;
    const rail = document.getElementById('railEdition');
    const slug = racineDe(P), b = peutModifier(P) ? lireBrouillon(slug) : null, piles = pile(slug);
    // Le mode modification se voit d'un coup d'œil : liseré et teinte de la barre, pastille d'état, rail d'outils.
    document.body.classList.toggle('edition', !!b);
    if (rail) rail.hidden = !b;
    if (!b) { outil = 'selection'; sourceLien = null; }
    poserClavier(); poserAide(!!b); brancherCanevas();
    if (!peutModifier(P)) { zone.replaceChildren(); return; }
    const bouton = (id, texte, titre, action, classe, inactif) => h('button', { class: 'tool' + (classe ? ' ' + classe : ''), id, type: 'button', title: titre, 'aria-label': titre, disabled: !!inactif, onclick: action }, texte);
    if (!b) { zone.replaceChildren(bouton('btnModifier', '✎ Modifier', 'Modifier ce schéma : déplacer, créer, relier, supprimer', commencer, 'pri')); return; }
    zone.replaceChildren(
      bouton('btnAnnuler', '↶', 'Annuler la dernière modification (Ctrl Z)', () => rejouer('annuler'), 'icone', !piles.annuler.length),
      bouton('btnRefaire', '↷', 'Rétablir (Ctrl Maj Z)', () => rejouer('refaire'), 'icone', !piles.refaire.length),
      h('span', { class: 'tag etat-edition ' + (b.modifie ? 'warn' : 'pri'), id: 'etatEdition' }, etatBrouillon(b)),
      bouton('btnEnregistrer', 'Enregistrer une version', 'Enregistrer une nouvelle version et continuer', () => enregistrer(false), '', !b.modifie),
      bouton('btnQuitterEdition', 'Terminer', 'Quitter le mode modification', quitter, 'pri'));
    if (rail) {
      rail.setAttribute('role', 'toolbar'); rail.setAttribute('aria-label', 'Outils de modification'); rail.setAttribute('aria-orientation', 'vertical');
      rail.replaceChildren(...OUTILS.map(o => { const e = h('button', { class: 'tool', type: 'button', id: o.id, title: o.nom + ' (' + o.touche + ') : ' + o.aide, 'aria-label': o.nom + ', touche ' + o.touche, 'aria-keyshortcuts': o.touche, 'data-outil': o.k, onclick: () => choisirOutil(o.k, true) }); e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + o.dessin + '</svg><span class="touche" aria-hidden="true">' + o.touche + '</span>'; return e; }));
    }
    majOutil();
  }
  const etatBrouillon = b => !b.modifie ? 'Mode modification' : 'Brouillon · ' + (b.n > 1 ? b.n + ' modifications' : '1 modification');

  // ---------- Rail d'outils, raccourcis et barre d'aide ----------
  const OUTILS = [
    { k: 'selection', id: 'btnOutilSelection', nom: 'Sélection', touche: 'V', aide: 'choisir et déplacer', dessin: '<path d="M5 3l5 17 2.5-7L20 10.5z"/>' },
    { k: 'main', id: 'btnOutilMain', nom: 'Déplacer la vue', touche: 'H', aide: 'tirer le schéma quand il est zoomé', dessin: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>' },
    { k: 'carte', id: 'btnAjoutNoeud', nom: 'Carte', touche: 'C', aide: 'poser une nouvelle carte', dessin: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M12 9.5v5M9.5 12h5"/>' },
    { k: 'lien', id: 'btnOutilLien', nom: 'Lien', touche: 'L', aide: 'relier deux cartes', dessin: '<circle cx="5" cy="18" r="2"/><path d="M7 16.5L18 6M13 6h5v5"/>' },
    { k: 'couche', id: 'btnOutilCouche', nom: 'Couche', touche: 'B', aide: 'ajouter une couche en bas du schéma', dessin: '<path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5"/>' }];
  const AIDES = {
    selection: [['Glisser', 'déplacer une carte'], ['Maj + clic', 'sélection multiple'], ['Double-clic', 'sur un nom : renommer · dans le vide : nouvelle carte'], ['Ctrl D', 'dupliquer'], ['Ctrl C', 'copier'], ['Ctrl V', 'coller'], ['Ctrl Z', 'annuler']],
    main: [['Glisser', 'déplacer la vue'], ['Ctrl + molette', 'zoomer'], ['0', 'revoir tout le schéma'], ['Échap', 'revenir à la sélection']],
    carte: [['Clic', 'poser la carte à cet endroit'], ['Entrée', 'la poser au premier emplacement libre'], ['Échap', 'revenir à la sélection']],
    lien: [['Clic', 'carte de départ, puis carte d’arrivée'], ['Échap', 'revenir à la sélection']] };
  function choisirOutil(k, parBouton) {
    if (k === 'couche') { outil = 'selection'; sourceLien = null; modifier(ajouterCouche); annoncer('Couche ajoutée en bas du schéma. Renommez-la dans l’Inspecteur.'); return; }
    // Outil Carte déjà choisi : le bouton (ou Entrée) pose la carte au premier emplacement libre.
    if (k === 'carte' && outil === 'carte' && parBouton) { outil = 'selection'; ajouterNoeud(); return; }
    outil = k; sourceLien = null;
    majOutil();
    annoncer('Outil ' + OUTILS.find(o => o.k === k).nom + '.');
  }
  function majOutil() {
    document.body.dataset.outil = outil;
    document.querySelectorAll('#railEdition [data-outil]').forEach(e => { if (e.dataset.outil !== 'couche') e.setAttribute('aria-pressed', String(e.dataset.outil === outil)); });
    document.querySelectorAll('#svg .node.source-lien').forEach(e => e.classList.remove('source-lien'));
    if (sourceLien) { const e = document.querySelector('#svg .node[data-id="' + CSS.escape(sourceLien) + '"]'); if (e) e.classList.add('source-lien'); }
    const a = document.getElementById('aideEdition');
    if (!a) return;
    const nom = OUTILS.find(o => o.k === outil).nom;
    a.replaceChildren(h('b', null, outil === 'lien' && sourceLien ? 'Lien : choisir la carte d’arrivée' : nom), ...(AIDES[outil] || []).map(([t, l]) => h('span', null, h('span', { class: 'kbd' }, t), ' ' + l)));
  }
  function poserAide(visible) {
    const scene = document.getElementById('viewFlux');
    if (!scene) return;
    let a = document.getElementById('aideEdition');
    if (!a) { a = h('div', { class: 'aide-edition', id: 'aideEdition', role: 'note', 'aria-label': 'Raccourcis de l’outil en cours' }); (document.getElementById('basCanevas') || scene).prepend(a); }
    a.hidden = !visible;
  }
  // Clics sur le schéma quand un outil autre que Sélection est choisi : ils passent avant ceux du moteur.
  function brancherCanevas() {
    const svg = document.getElementById('svg');
    if (!svg || svg._outils) return;
    svg._outils = true;
    const pris = () => document.body.classList.contains('edition') && outil !== 'selection';
    const carteDe = ev => { const g = ev.target.closest && ev.target.closest('.node[data-id]'); return g ? g.dataset.id : null; };
    const agir = ev => {
      const P = courant(), id = carteDe(ev);
      if (outil === 'carte') {
        if (id) return;
        const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
        const q = p.matrixTransform(svg.getScreenCTM().inverse());
        outil = 'selection'; ajouterIci(P, Math.round(q.x / 8) * 8, Math.round(q.y / 8) * 8);
      } else if (outil === 'lien') {
        if (!id) return;
        if (!sourceLien) { sourceLien = id; majOutil(); annoncer('Carte de départ choisie. Choisissez la carte d’arrivée.'); }
        else if (id !== sourceLien) { const s = sourceLien; outil = 'selection'; sourceLien = null; relier(P, s, id); }
      }
    };
    ['pointerdown', 'dblclick'].forEach(t => svg.addEventListener(t, ev => { if (pris()) ev.stopPropagation(); }, true));
    svg.addEventListener('click', ev => { if (!pris()) return; ev.stopPropagation(); ev.preventDefault(); agir(ev); }, true);
    svg.addEventListener('keydown', ev => { if (!pris() || outil !== 'lien' || (ev.key !== 'Enter' && ev.key !== ' ') || !carteDe(ev)) return; ev.stopPropagation(); ev.preventDefault(); agir(ev); }, true);
  }
  function poserClavier() {
    if (clavierMis) return;
    clavierMis = true;
    document.addEventListener('keydown', ev => {
      if (!document.body.classList.contains('edition') || document.querySelector('dialog[open],details.menu[open]')) return;
      const a = document.activeElement || {};
      if (/INPUT|TEXTAREA|SELECT/.test(a.tagName || '') || a.isContentEditable) return;
      const k = ev.key.toLowerCase();
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (k === 'z' || k === 'y')) { ev.preventDefault(); rejouer(k === 'y' || ev.shiftKey ? 'refaire' : 'annuler'); return; }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const rail = document.getElementById('railEdition');
      if (!rail || !rail.offsetParent) return;   // le rail n'existe que sur le schéma des flux
      if (ev.key === 'Escape' && outil !== 'selection') { ev.stopPropagation(); choisirOutil('selection'); return; }
      const o = OUTILS.find(o => o.touche.toLowerCase() === k);
      if (o) { ev.preventDefault(); choisirOutil(o.k); }
    }, true);
  }

  // ---------- Formulaires dans l'Inspecteur ----------
  const champ = (libelle, nom, valeur, attrs) => h('label', null, libelle, h('input', Object.assign({ name: nom, value: valeur == null ? '' : valeur }, attrs)));
  const zoneTexte = (libelle, nom, valeur) => h('label', null, libelle, h('textarea', { name: nom, value: valeur == null || valeur === '—' ? '' : valeur }));
  const liste = (libelle, nom, options, valeur) => h('label', null, libelle, h('select', { name: nom }, options.map(([v, l]) => h('option', { value: v, selected: v === valeur }, l))));
  const lire = f => Object.fromEntries(new FormData(f));
  // Section repliable : un titre, et un résumé d'une ligne quand elle est fermée. L'état ouvert ou fermé est retenu dans l'onglet.
  function section(cle, titre, resume, ...contenu) {
    let ouvert = true; try { ouvert = sessionStorage.getItem('atlas.insp.' + cle) !== '0'; } catch (x) {}
    const d = h('details', { class: 'esec', 'data-sec': cle, open: ouvert }, h('summary', null, h('span', null, titre), resume ? h('span', { class: 'resume' }, resume) : null), h('div', { class: 'ecorps' }, ...contenu));
    d.addEventListener('toggle', () => { try { sessionStorage.setItem('atlas.insp.' + cle, d.open ? '1' : '0'); } catch (x) {} });
    return d;
  }
  // Choix segmenté (boutons radio) : le choix actif porte une coche, pas seulement une couleur.
  const segments = (legende, nom, options, valeur) => h('fieldset', { class: 'eseg' }, h('legend', null, legende), options.map(([v, l]) => h('label', null, h('input', { type: 'radio', name: nom, value: v, checked: v === valeur }), h('span', null, l))));
  // Édition sur place : un champ modifié s'enregistre aussitôt dans le brouillon, sans bouton « Appliquer ». Ctrl Z l'annule.
  // Le schéma est redessiné ; le focus revient sur le champ où l'on se trouve.
  function surPlace(f) {
    f.noValidate = true;
    f.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'radio') { ev.preventDefault(); ev.target.dispatchEvent(new Event('change', { bubbles: true })); } });
    f.addEventListener('change', () => setTimeout(() => {
      if (!f.isConnected) return;
      const a = document.activeElement, repere = a && a.form && a.form.id && a.name ? [a.form.id, a.name, a.type === 'radio' ? a.value : null] : null;
      f.dispatchEvent(new Event('submit', { cancelable: true }));
      if (!repere) return;
      const g = document.getElementById(repere[0]); if (!g) return;
      const cible = repere[2] != null ? g.querySelector(`input[name="${repere[1]}"][value="${repere[2]}"]`) : g.elements[repere[1]];
      if (cible && cible.focus && document.activeElement !== cible) cible.focus();
    }, 0));
    return f;
  }
  const compter = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');

  function panneau(p, P, sel) {
    const carte = p.querySelector('.pcard') || p;
    const b = lireBrouillon(racineDe(P)), c = b && cibleDe(P, b.contenu);
    if (!c) return;
    const couches = Object.entries(c.TIER || {}).map(([k, t]) => [k, t.n]);
    const categories = [...new Set([...(c.filtres || []).flatMap(f => f.cats || []), ...(c.E || []).map(e => e.c)])].map(k => { const f = (c.filtres || []).find(f => (f.cats || []).includes(k)); return [k, f ? f.label : k]; });

    if (sel.noeud) {
      const n = c.N.find(x => x.id === sel.noeud); if (!n) return;
      const d = (c.D && c.D[n.id]) || {};
      const f = h('form', { class: 'eform', id: 'formNoeud', onsubmit: ev => {
        ev.preventDefault(); const v = lire(f);
        modifier(c2 => {
          const m = c2.N.find(x => x.id === n.id);
          m.l = v.l.trim() || m.l; m.s = v.s.trim(); m.w = Math.max(90, Math.min(400, Math.round(+v.w) || 150));
          if (v.t !== m.t && c2.TIER[v.t]) { m.t = v.t; rangerDansArch(c2, m.id, v.t); const bd = (c2.BANDS || []).find(x => x.t === v.t); if (bd) m.y = Math.round((bd.y0 + bd.y1) / 20) * 10; }
          if (v.ic && AtlasIcones.connue(v.ic)) m.ic = v.ic; else delete m.ic;
          if (v.hote && c2.PHYS && c2.PHYS[v.hote]) m.hote = v.hote; else delete m.hote;
          c2.D = c2.D || {}; c2.D[m.id] = Object.assign({}, c2.D[m.id], { role: v.role.trim(), ports: v.ports.trim() || undefined, flux: v.flux.trim(), note: v.note.trim() || '—' });
        });
      } },
        h('h3', null, 'Carte'),
        section('carte.identite', 'Identité', n.l + ' · ' + ((c.TIER[n.t] || {}).n || n.t),
          champ('Nom', 'l', n.l, { maxLength: 60 }), champ('Sous-titre', 's', n.s, { maxLength: 80 }),
          liste('Couche', 't', couches, n.t), champ('Largeur (px)', 'w', n.w || 150, { type: 'number', min: 90, max: 400, step: 10 }),
          liste('Icône (mode icônes)', 'ic', [['', 'Automatique : ' + AtlasIcones.NOMS[AtlasIcones.pourCarte({ l: n.l, s: n.s }, (c.TIER[n.t] || {}).n)]], ...AtlasIcones.LISTE.map(([id, nom, cat]) => [id, AtlasIcones.CATEGORIES[cat] + ' · ' + nom])], n.ic || '')),
        section('carte.fiche', 'Fiche', compter([d.role, d.ports, d.flux, d.note && d.note !== '—' ? d.note : ''].filter(Boolean).length, 'champ') + ' sur 4',
          zoneTexte('Rôle', 'role', d.role), champ('Ports', 'ports', d.ports), zoneTexte('En résumé', 'flux', d.flux), zoneTexte('Vigilance', 'note', d.note)),
        Object.keys(c.PHYS || {}).length ? section('carte.hote', 'Hébergement', n.hote && c.PHYS[n.hote] ? c.PHYS[n.hote].name : 'non précisé',
          liste('Hébergé sur (équipement de la vue physique)', 'hote', [['', '— non précisé —'], ...Object.entries(c.PHYS).map(([k, e]) => [k, e.name])], n.hote || '')) : null,
        h('div', { class: 'rang' },
          h('button', { class: 'tool danger', type: 'button', id: 'btnSupprNoeud', onclick: () => { if (!confirm('Supprimer « ' + n.l + ' » et ses liens ?')) return; selectionner(null); modifier(c2 => retirerNoeud(c2, n.id)); } }, 'Supprimer le composant')));
      const autres = c.N.filter(x => x.id !== n.id).map(x => [x.id, x.l]);
      const err = h('div', { class: 'err', role: 'alert' });
      surPlace(f);
      const sesLiens = c.E.filter(e => e.s === n.id || e.t === n.id), nomCarte = x => (c.N.find(m => m.id === x) || { l: x }).l;
      const lien = h('form', { class: 'eform', id: 'formLien', onsubmit: ev => {
        ev.preventDefault(); const v = lire(lien); err.textContent = '';
        const s = v.sens === 'vers' ? n.id : v.autre, t = v.sens === 'vers' ? v.autre : n.id;
        if (c.E.some(e => e.s === s && e.t === t)) { err.textContent = 'Ce lien existe déjà : cliquez le trait pour le modifier.'; return; }
        selectionner(s + '>' + t);
        modifier(c2 => { c2.E.push({ s, t, c: v.c || 'flux', p: v.p.trim() || '—', r: v.r.trim() }); });
      } },
        h('h3', null, 'Liens'),
        section('carte.liens', 'Liens de cette carte', compter(sesLiens.length, 'lien'),
          sesLiens.length ? h('div', { class: 'eliens', id: 'liensCarte' }, sesLiens.map(e => h('button', { type: 'button', title: 'Ouvrir ce lien', onclick: () => { selectionner(cleDe(e)); relancer(); } }, h('span', null, (e.s === n.id ? '→ ' + nomCarte(e.t) : '← ' + nomCarte(e.s))), h('small', null, e.p)))) : h('p', null, 'Aucun lien pour l’instant.')),
        h('h3', null, 'Ajouter un lien'),
        autres.length ? [liste('Sens', 'sens', [['vers', 'De ce composant vers…'], ['depuis', 'Vers ce composant, depuis…']], 'vers'), liste('Autre composant', 'autre', autres, autres[0][0]),
          categories.length ? liste('Catégorie', 'c', categories, categories[0][0]) : champ('Catégorie', 'c', 'flux'),
          champ('Port', 'p', '', { maxLength: 40, placeholder: 'Ex. 443' }), champ('Rôle du flux', 'r', '', { maxLength: 200 }), err,
          h('div', { class: 'rang' }, h('button', { class: 'tool actif', type: 'submit', id: 'btnAjoutLien' }, 'Ajouter le lien'))] : h('p', null, 'Il faut au moins deux composants pour créer un lien.'));
      carte.append(f, lien);
      return;
    }
    if (sel.flux) {
      const e = c.E.find(x => cleDe(x) === sel.flux); if (!e) return;
      const err = h('div', { class: 'err', role: 'alert' });
      const f = h('form', { class: 'eform', id: 'formFlux', onsubmit: ev => {
        ev.preventDefault(); const v = lire(f);
        modifier(c2 => { const m = c2.E.find(x => cleDe(x) === sel.flux); m.c = v.c || m.c; m.p = v.p.trim() || '—'; m.r = v.r.trim(); if (v.statut) m.statut = v.statut; else { delete m.statut; delete m.ferme; } });
      } },
        h('h3', null, 'Lien'),
        section('lien.flux', 'Flux', (categories.find(x => x[0] === e.c) || [0, e.c])[1] + ' · ' + e.p,
          categories.length ? liste('Catégorie', 'c', categories, e.c) : champ('Catégorie', 'c', e.c),
          champ('Port', 'p', e.p, { maxLength: 40 }), champ('Rôle du flux', 'r', e.r, { maxLength: 200 })),
        section('lien.statut', 'Statut', (STATUTS.find(x => x[0] === (e.statut || (e.ferme ? 'ferme' : ''))) || STATUTS[0])[1],
          segments('Statut du flux', 'statut', STATUTS, e.statut || (e.ferme ? 'ferme' : ''))),
        e.interne || (e.statut || (e.ferme ? 'ferme' : '')) === 'ferme' ? null : section('lien.revue', 'Revue', e.revu ? 'revu le ' + e.revu.split('-').reverse().join('/') : 'jamais revu',
          h('p', { id: 'revueLien' }, e.revu ? 'Dernière revue : ' + e.revu.split('-').reverse().join('/') + '.' : 'Ce flux n’a jamais été revu.'),
          h('div', { class: 'rang' }, h('button', { class: 'tool actif', type: 'button', id: 'btnRevuAujourdhui', title: 'Note que ce flux a été vérifié aujourd’hui : toujours utile, bon port, bon statut', onclick: () => modifier(c2 => { const m = c2.E.find(x => cleDe(x) === sel.flux); if (m) m.revu = new Date().toISOString().slice(0, 10); }) }, '✓ Marquer comme revu'),
            e.revu ? h('button', { class: 'tool', type: 'button', id: 'btnRevuEffacer', onclick: () => modifier(c2 => { const m = c2.E.find(x => cleDe(x) === sel.flux); if (m) delete m.revu; }) }, 'Effacer la date') : null)),
        section('lien.trace', 'Tracé', e.via && e.via.length ? compter(e.via.length, 'point') + ' de passage' : 'direct',
          h('p', { id: 'traceLien' }, e.via && e.via.length ? 'Ce trait passe par ' + compter(e.via.length, 'point') + '. Glissez un point pour le déplacer, double-cliquez dessus pour l’enlever.' : 'Trait direct. Glissez le rond au milieu du trait pour le plier.'),
          e.via && e.via.length ? h('div', { class: 'rang' }, h('button', { class: 'tool', type: 'button', id: 'btnTraceDirect', onclick: () => modifier(c2 => { const m = c2.E.find(x => cleDe(x) === sel.flux); if (m) delete m.via; }) }, 'Revenir au trait direct')) : null),
        err,
        h('div', { class: 'rang' },
          h('button', { class: 'tool', type: 'button', id: 'btnInverser', onclick: () => {
            if (c.E.some(x => x.s === e.t && x.t === e.s)) { err.textContent = 'Le lien inverse existe déjà.'; return; }
            selectionner(e.t + '>' + e.s);
            modifier(c2 => { const m = c2.E.find(x => cleDe(x) === sel.flux); oublierFlux(c2, [sel.flux]); [m.s, m.t] = [m.t, m.s]; delete m.via; });
          } }, 'Inverser le sens'),
          h('button', { class: 'tool danger', type: 'button', id: 'btnSupprFlux', onclick: () => { selectionner(null); modifier(c2 => { c2.E = c2.E.filter(x => cleDe(x) !== sel.flux); oublierFlux(c2, [sel.flux]); }); } }, 'Supprimer le lien')));
      surPlace(f);
      carte.append(f);
      return;
    }
    if (sel.serveur) { physSel = sel.serveur; carte.append(formulaireServeur(c, sel.serveur)); return; }
    if (sel.parefeu) { physSel = 'fw:' + sel.parefeu; carte.append(formulairePareFeu(c, sel.parefeu)); return; }
    physSel = null;
    if (sel.phy) { carte.append(outilsPhysique(c)); return; }
    if (scnEdition && c.SCN && c.SCN[scnEdition]) { carte.replaceChildren(editeurSimulation(c, scnEdition)); return; }
    scnEdition = null;
    carte.append(h('div', { class: 'eform' }, h('h3', null, 'Mode modification'),
      h('p', null, 'Tout se fait sur le schéma : glissez une carte pour la déplacer ; tirez la flèche de son bord droit vers une autre carte pour créer un lien ; glissez le rond au milieu d’un trait pour le plier ; double-cliquez dans le vide pour ajouter un composant. Cliquez une carte ou un trait pour modifier ses informations. Rien n’est enregistré tant que vous n’avez pas cliqué « Enregistrer ».')),
      listePoints(c), listeSimulations(c), listeCouches(c));
  }

  // ---------- Points ouverts : ajouter, reformuler, cocher « clos », retirer ----------
  // Un point est un texte (ancienne forme) ou { t, clos }. On écrit toujours la forme la plus simple.
  function listePoints(c) {
    const lire = x => (x && typeof x === 'object') ? { t: String(x.t || ''), clos: x.clos === true } : { t: String(x || ''), clos: false };
    const ecrire = p => (p.clos ? { t: p.t, clos: true } : p.t);
    const points = (c.ecarts || []).map(lire);
    const changer = (i, fn, focus) => { modifier(c2 => { const L = (c2.ecarts || []).map(lire); fn(L); c2.ecarts = L.filter(p => p.t.trim()).map(ecrire); }); // Le panneau est redessiné juste après : on rend le focus une fois le nouveau panneau en place.
      // Si l'on a déjà fait autre chose entre-temps, on ne reprend pas le focus : il gênerait les raccourcis du schéma.
      const tour = tourFocus;
      if (focus) [0, 80, 250].forEach(d => setTimeout(() => { if (tour !== tourFocus) return; const e = document.querySelector(focus); if (e && document.activeElement !== e && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected)) e.focus(); }, d)); };
    return h('div', { class: 'eform', id: 'listePoints' }, h('h3', null, 'Points ouverts'),
      points.length ? points.map((p, i) => h('div', { class: 'ebloc', 'data-point': String(i) },
        h('textarea', { rows: 2, maxLength: 300, 'aria-label': 'Point ' + (i + 1), id: 'point-' + i, style: p.clos ? 'text-decoration:line-through' : null,
          onchange: ev => { const v = ev.target.value.replace(/\s+/g, ' ').trim(); if (!v) { ev.target.value = p.t; return; } if (v !== p.t) changer(i, L => { L[i].t = v; }); } }, p.t),
        h('div', { class: 'tete' },
          h('label', { style: 'display:flex;align-items:center;gap:6px;flex-direction:row' }, h('input', { type: 'checkbox', id: 'point-clos-' + i, checked: p.clos, onchange: ev => { const v = ev.target.checked; changer(i, L => { L[i].clos = v; }, '#point-clos-' + i); } }), 'Clos'),
          h('span', { class: 'pousse' }),
          mini('✕', 'Retirer le point ' + (i + 1), () => { if (confirm('Retirer ce point ?\n« ' + p.t.slice(0, 120) + ' »')) changer(i, L => { L.splice(i, 1); }, '#btnAjoutPoint'); }))))
        : h('p', { id: 'aucunPoint' }, 'Aucun point ouvert. Notez ici ce qui reste à décider ou à vérifier.'),
      h('form', { class: 'rang', onsubmit: ev => { ev.preventDefault(); const z = ev.target.elements.t, v = z.value.replace(/\s+/g, ' ').trim(); if (!v) return; changer(points.length, L => { L.push({ t: v, clos: false }); }, '#nouveauPoint'); } },
        h('input', { name: 't', id: 'nouveauPoint', maxLength: 300, placeholder: 'Nouveau point', 'aria-label': 'Nouveau point ouvert', style: 'flex:1;min-width:0' }),
        h('button', { class: 'tool actif', type: 'submit', id: 'btnAjoutPoint' }, '＋ Point')));
  }

  // ---------- Simulations : étapes ordonnées, datées ou non, qui allument des liens ----------
  const mini = (texte, titre, action, inactif, id) => h('button', { class: 'emini', type: 'button', title: titre, 'aria-label': titre, disabled: !!inactif, onclick: action, id }, texte);
  function listeSimulations(c) {
    const cles = Object.keys(c.SCN || {});
    return h('div', { class: 'eform', id: 'listeSimulations' }, h('h3', null, 'Simulations'),
      cles.length ? cles.map(k => h('div', { class: 'ebloc' }, h('div', { class: 'tete' }, h('span', null, (c.SCN[k].icon || '▶') + ' ' + c.SCN[k].name), h('span', { class: 'pousse' }),
        h('span', null, (c.SCN[k].steps || []).length + ' étape(s)'), mini('Modifier', 'Modifier la simulation ' + c.SCN[k].name, () => { scnEdition = k; etapeActive = 0; selectionner(null); relancer(); })))) : h('p', { id: 'aucuneSimulation' }, 'Aucune simulation. Rejouez un parcours ou un incident, étape par étape.'),
      h('div', { class: 'rang' }, h('button', { class: 'tool actif', type: 'button', id: 'btnAjoutSimulation', onclick: () => {
        modifier(c2 => { c2.SCN = c2.SCN || {}; let n = 1; while (c2.SCN['s' + n]) n++; scnEdition = 's' + n; etapeActive = 0; c2.SCN[scnEdition] = { name: 'Nouvelle simulation', icon: '▶', steps: [{ e: [], d: 'Première étape' }] }; selectionner(null); });
      } }, '＋ Simulation')));
  }
  function editeurSimulation(c, k) {
    const sc = c.SCN[k], nom = id => { const n = c.N.find(x => x.id === id); return n ? n.l : id; };
    const libFlux = cle => { const e = c.E.find(x => cleDe(x) === cle); return e ? `${nom(e.s)} → ${nom(e.t)} · ${e.p}` : cle; };
    const surEtape = (i, fn, redessiner) => modifier(c2 => fn(c2.SCN[k].steps[i], c2.SCN[k].steps), { redessiner });
    etapeActive = Math.max(0, Math.min(etapeActive, (sc.steps || []).length - 1));
    setTimeout(() => { const A = window.__arch, st = (sc.steps || [])[etapeActive]; if (A && A.eclairer && st && scnEdition === k) A.eclairer(st.e || [], st.n || []); }, 0);
    const etapes = (sc.steps || []).map((st, i) => h('div', { class: 'ebloc' + (i === etapeActive ? ' active' : ''), 'data-etape': i },
      h('div', { class: 'tete' }, h('span', null, 'Étape ' + (i + 1)), h('span', { class: 'pousse' }),
        mini('↑', 'Monter l’étape ' + (i + 1), () => surEtape(i, (x, L) => { [L[i - 1], L[i]] = [L[i], L[i - 1]]; }, true), i === 0),
        mini('↓', 'Descendre l’étape ' + (i + 1), () => surEtape(i, (x, L) => { [L[i + 1], L[i]] = [L[i], L[i + 1]]; }, true), i === sc.steps.length - 1),
        mini('✕', 'Supprimer l’étape ' + (i + 1), () => surEtape(i, (x, L) => { L.splice(i, 1); }, true))),
      h('label', null, 'Date et heure (UTC, facultatif)', h('input', { type: 'datetime-local', step: 1, name: 't', value: st.t ? String(st.t).slice(0, 19) : '', onchange: ev => surEtape(i, x => { if (ev.target.value) x.t = (ev.target.value.length === 16 ? ev.target.value + ':00' : ev.target.value) + 'Z'; else delete x.t; }, false) })),
      h('label', null, 'Ce qui se passe', h('textarea', { name: 'd', value: st.d || '', onchange: ev => surEtape(i, x => { x.d = ev.target.value.trim(); }, false) })),
      h('label', null, 'Techniques MITRE ATT&CK (facultatif)', h('input', { name: 'm', value: (st.m || []).join(', '), placeholder: 'T1190, T1566.001', list: 'listeAttack', autocomplete: 'off', spellcheck: false,
        onchange: ev => { const lu = window.AtlasAttack.saisir(ev.target.value); if (lu.rejets.length) annoncer('Ignoré : ' + lu.rejets.join(', ') + '. Une technique s’écrit T1190 ou T1566.001.'); surEtape(i, x => { if (lu.techniques.length) x.m = lu.techniques; else delete x.m; }, true); } })),
      (st.m || []).length ? h('p', { class: 'aideAttack' }, st.m.map(idt => { const t = window.AtlasAttack.lire(idt); return t && t.nom ? idt + ' : ' + t.nom + (t.tactiqueNom ? ' (' + t.tactiqueNom + ')' : '') : idt; }).join(' · ')) : null,
      h('div', { class: 'rang' }, h('button', { class: 'tool', type: 'button', 'data-choisir': i, 'aria-pressed': String(i === etapeActive), title: 'Les clics sur le schéma agissent sur cette étape', onclick: () => { etapeActive = i; relancer(); } }, i === etapeActive ? '✓ Étape choisie sur le schéma' : 'Choisir sur le schéma')),
      i === etapeActive ? h('p', null, 'Cliquez un lien du schéma pour l’allumer ou l’éteindre, une carte pour la mettre en alerte.') : null,
      (st.n || []).length ? h('div', { class: 'rang' }, st.n.map(idn => h('span', { class: 'epuce alerte' }, '⚠ ' + nom(idn), h('button', { type: 'button', title: 'Retirer cette alerte', 'aria-label': 'Retirer l’alerte sur ' + nom(idn), onclick: () => surEtape(i, x => { x.n = (x.n || []).filter(y => y !== idn); if (!x.n.length) delete x.n; }, true) }, '✕')))) : null,
      h('div', { class: 'rang' }, (st.e || []).map(cle => h('span', { class: 'epuce' }, libFlux(cle), h('button', { type: 'button', title: 'Retirer ce lien de l’étape', 'aria-label': 'Retirer ' + libFlux(cle), onclick: () => surEtape(i, x => { x.e = x.e.filter(y => y !== cle); }, true) }, '✕')))),
      h('label', null, 'Lien allumé à cette étape', h('select', { name: 'lien', onchange: ev => { const v = ev.target.value; if (v) surEtape(i, x => { x.e = [...(x.e || []), v]; }, true); } },
        h('option', { value: '' }, 'Ajouter un lien…'), c.E.map(cleDe).filter(x => !(st.e || []).includes(x)).map(x => h('option', { value: x }, libFlux(x)))))));
    return h('div', { class: 'eform', id: 'editeurSimulation' }, h('h3', null, 'Modifier la simulation'),
      h('datalist', { id: 'listeAttack' }, window.AtlasAttack.TECHNIQUES.map(idt => h('option', { value: idt }, window.AtlasAttack.lire(idt).nom))),
      h('div', { class: 'rang' }, h('button', { class: 'tool', type: 'button', id: 'btnRetourSimulations', onclick: () => { scnEdition = null; relancer(); } }, '← Retour')),
      h('label', null, 'Nom', h('input', { name: 'name', value: sc.name || '', maxLength: 60, onchange: ev => modifier(c2 => { c2.SCN[k].name = ev.target.value.trim() || c2.SCN[k].name; }) })),
      h('label', null, 'Icône (un caractère ou un émoji)', h('input', { name: 'icon', value: sc.icon || '', maxLength: 4, onchange: ev => modifier(c2 => { c2.SCN[k].icon = ev.target.value.trim() || '▶'; }) })),
      etapes,
      h('div', { class: 'rang' },
        h('button', { class: 'tool actif', type: 'button', id: 'btnAjoutEtape', onclick: () => { etapeActive = (sc.steps || []).length; modifier(c2 => { c2.SCN[k].steps.push({ e: [], d: '' }); }); } }, '＋ Étape'),
        h('button', { class: 'tool', type: 'button', id: 'btnTrierEtapes', title: 'Range les étapes datées dans l’ordre chronologique', onclick: () => modifier(c2 => { const L = c2.SCN[k].steps; c2.SCN[k].steps = L.map((x, i) => [x, i]).sort((a, b) => (a[0].t && b[0].t ? Date.parse(a[0].t) - Date.parse(b[0].t) : 0) || a[1] - b[1]).map(x => x[0]); }) }, 'Trier par date'),
        h('button', { class: 'tool danger', type: 'button', id: 'btnSupprSimulation', onclick: () => { if (!confirm('Supprimer la simulation « ' + sc.name + ' » ?')) return; scnEdition = null; modifier(c2 => { delete c2.SCN[k]; }); } }, 'Supprimer la simulation')));
  }

  // ---------- Couches : les bandes horizontales du schéma ----------
  function listeCouches(c) {
    const bandes = (c.BANDS || []).slice().sort((a, b) => a.y0 - b.y0);
    const decaler = (c2, depuis, delta) => {
      (c2.BANDS || []).forEach(b => { if (b.y0 >= depuis) { b.y0 += delta; b.y1 += delta; } });
      (c2.N || []).forEach(n => { if (n.y >= depuis) n.y += delta; });
      (c2.FW || []).forEach(f => { if (f.y >= depuis) f.y += delta; });
      (c2.E || []).forEach(e => (e.via || []).forEach(p => { if (p[1] >= depuis) p[1] += delta; }));
      if (c2.view) c2.view.h = Math.max(200, c2.view.h + delta);
    };
    const blocs = Object.entries(c.TIER || {}).map(([k, t]) => {
      const b = bandes.find(x => x.t === k), nb = c.N.filter(n => n.t === k).length;
      const couleurs = PALETTE.some(p => p[0] === t.c) ? PALETTE : [[t.c, 'Actuelle'], ...PALETTE];
      return h('div', { class: 'ebloc', 'data-couche': k },
        h('label', null, 'Nom', h('input', { name: 'n', value: t.n, maxLength: 60, onchange: ev => modifier(c2 => { const v = ev.target.value.trim(); if (!v) return; (c2.ARCH || []).forEach(L => { if (L.tier === k && L.title === c2.TIER[k].n) L.title = v; }); c2.TIER[k].n = v; }) })),
        h('label', null, 'Couleur', h('select', { name: 'c', onchange: ev => modifier(c2 => { c2.TIER[k].c = ev.target.value; }) }, couleurs.map(([v, l]) => h('option', { value: v, selected: v === t.c }, l)))),
        b ? h('label', null, 'Hauteur de la bande (px)', h('input', { type: 'number', name: 'h', min: 80, max: 900, step: 10, value: b.y1 - b.y0, onchange: ev => modifier(c2 => {
          const b2 = c2.BANDS.find(x => x.t === k && x.y0 === b.y0), voulu = Math.max(80, Math.min(900, Math.round(+ev.target.value) || 0)), delta = voulu - (b2.y1 - b2.y0);
          if (!delta) return; const bas = b2.y1; b2.y1 += delta; decaler(c2, bas, delta);
        }) })) : null,
        h('div', { class: 'tete' }, h('span', null, nb + ' composant(s)'), h('span', { class: 'pousse' }),
          mini('Supprimer', nb ? 'Déplacez d’abord ses composants dans une autre couche' : 'Supprimer la couche ' + t.n, () => modifier(c2 => {
            const b2 = (c2.BANDS || []).find(x => x.t === k); delete c2.TIER[k]; c2.BANDS = (c2.BANDS || []).filter(x => x.t !== k); c2.ARCH = (c2.ARCH || []).filter(L => L.tier !== k);
            if (b2) decaler(c2, b2.y1, -(b2.y1 - b2.y0 + 20));
          }), nb > 0 || Object.keys(c.TIER).length < 2)));
    });
    return h('div', { class: 'eform', id: 'listeCouches' }, h('h3', null, 'Couches'), blocs,
      h('div', { class: 'rang' }, h('button', { class: 'tool actif', type: 'button', id: 'btnAjoutCouche', onclick: () => modifier(ajouterCouche) }, '＋ Couche')));
  }
  function ajouterCouche(c2) {
    let n = 1; while (c2.TIER['c' + n]) n++;
    const bas = Math.max(14, ...(c2.BANDS || []).map(b => b.y1 + 20));
    c2.TIER['c' + n] = { c: PALETTE[Object.keys(c2.TIER).length % PALETTE.length][0], n: 'Nouvelle couche' };
    c2.BANDS = c2.BANDS || []; c2.BANDS.push({ t: 'c' + n, y0: bas, y1: bas + 108 });
    c2.ARCH = c2.ARCH || []; c2.ARCH.push({ tier: 'c' + n, title: 'Nouvelle couche', groups: [{ n: 'Composants', ids: [] }] });
    if (c2.view) c2.view.h = Math.max(c2.view.h, bas + 108 + 30);
  }

  // ---------- Architecture physique : serveurs, pare-feu, liens ----------
  const TYPES_LIEN = [['down', 'Flèche vers l’autre serveur'], ['pair', 'Aller-retour'], ['adm', 'Administration (trait latéral)']];
  const physDe = c => { c.PHYS = c.PHYS || {}; c.FWRULES = c.FWRULES || {}; c.physLayout = c.physLayout || { viewBox: '0 0 940 600', S: {}, FB: [], liens: [] }; const L = c.physLayout; L.S = L.S || {}; L.FB = L.FB || []; L.liens = L.liens || []; return L; };
  // La vue physique s'agrandit pour contenir tout ce qu'on y pose.
  function ajusterVue(c) {
    const L = physDe(c); let w = 940, hh = 200;
    Object.values(L.S).forEach(s => { w = Math.max(w, s.cx + s.w / 2 + 40); hh = Math.max(hh, s.cy + s.h / 2 + 40); });
    L.FB.forEach(f => { w = Math.max(w, (f.x || 560) + 145); hh = Math.max(hh, f.y + 60); });
    L.viewBox = `0 0 ${Math.ceil(w)} ${Math.ceil(hh)}`;
  }
  // Baies du diagramme : sans liste déclarée, tout tient dans « Baie A ».
  function listeBaies(c) {
    const baies = Array.isArray(c.BAIES) && c.BAIES.length ? c.BAIES : [{ id: 'A', nom: 'Baie A' }];
    const ecrire = (c2, fn) => { if (!Array.isArray(c2.BAIES) || !c2.BAIES.length) c2.BAIES = [{ id: 'A', nom: 'Baie A' }]; fn(c2.BAIES); };
    return h('div', { id: 'listeBaies' }, baies.map((b, i) => h('div', { class: 'ebloc', 'data-baie': b.id },
      h('label', null, 'Nom de la baie', h('input', { value: b.nom || '', maxLength: 40, 'aria-label': 'Nom de la baie ' + (i + 1), onchange: ev => { const v = ev.target.value.trim(); if (v) modifier(c2 => ecrire(c2, B => { B[i].nom = v; })); else ev.target.value = b.nom || ''; } })),
      h('label', null, 'Salle (facultatif)', h('input', { value: b.salle || '', maxLength: 40, 'aria-label': 'Salle de la baie ' + (i + 1), onchange: ev => { const v = ev.target.value.trim(); modifier(c2 => ecrire(c2, B => { if (v) B[i].salle = v; else delete B[i].salle; })); } })),
      baies.length > 1 ? h('div', { class: 'tete' }, h('span', { class: 'pousse' }), mini('✕', 'Retirer la baie ' + (b.nom || b.id) + ' (ses équipements vont dans la première)', () => { if (!confirm('Retirer « ' + (b.nom || b.id) + ' » ?\nSes équipements sont gardés : ils vont dans la première baie.')) return; modifier(c2 => { ecrire(c2, B => { B.splice(i, 1); }); Object.values(c2.PHYS || {}).forEach(S => { if (S.baie === b.id) { delete S.baie; delete S.position; } }); }); })) : null)),
      h('div', { class: 'rang' }, h('button', { class: 'tool', type: 'button', id: 'btnAjoutBaie', onclick: () => modifier(c2 => ecrire(c2, B => { let n = 0, id; do { id = String.fromCharCode(65 + (n++ % 26)) + (n > 26 ? Math.floor(n / 26) : ''); } while (B.some(x => x.id === id)); B.push({ id, nom: 'Baie ' + id }); })) }, '＋ Baie')));
  }
  function outilsPhysique(c) {
    return h('div', { class: 'eform', id: 'outilsPhysique' }, h('h3', null, 'Architecture physique'),
      h('p', null, 'Cliquez un équipement de la baie pour le modifier, changer sa place ou tirer un câble. Sans position, il est rangé de haut en bas.'),
      listeBaies(c),
      h('div', { class: 'rang' },
        h('button', { class: 'tool actif', type: 'button', id: 'btnAjoutServeur', onclick: () => modifier(c2 => {
          const L = physDe(c2); let n = 1; while (c2.PHYS['H' + n] || L.S['H' + n]) n++;
          const t = Object.keys(c2.TIER)[0]; if (!t) return;
          const libre = (x, y) => !Object.values(L.S).some(s => Math.abs(s.cx - x) < 300 && Math.abs(s.cy - y) < 90);
          let x = 170, y = 50; while (!libre(x, y)) { x += 310; if (x > 800) { x = 170; y += 120; } }
          c2.PHYS['H' + n] = { tier: t, name: 'Nouveau serveur', sub: 'à décrire', rows: [] };
          L.S['H' + n] = { cx: x, cy: y, w: 290, h: 58 }; ajusterVue(c2); physSel = 'H' + n;
        }) }, '＋ Serveur'),
        h('button', { class: 'tool actif', type: 'button', id: 'btnAjoutPareFeu', onclick: () => modifier(c2 => {
          const L = physDe(c2); let n = 1; while (c2.FWRULES['F' + n]) n++;
          const bas = Math.max(40, ...Object.values(L.S).map(s => s.cy + s.h / 2 + 50), ...L.FB.map(f => f.y + 60));
          c2.FWRULES['F' + n] = { name: 'Pare-feu', sub: '', segs: [], note: '' };
          L.FB.push({ id: 'F' + n, y: bas, t: 'Nouveau pare-feu', x: 470 }); ajusterVue(c2); physSel = 'fw:F' + n;
        }) }, '＋ Pare-feu')));
  }
  function formulaireServeur(c, id) {
    const L = physDe(c), S = c.PHYS[id], pos = L.S[id];
    if (!S || !pos) return h('div');
    const couches = Object.entries(c.TIER || {}).map(([k, t]) => [k, t.n]);
    const nomDe = x => (c.PHYS[x] ? c.PHYS[x].name : x);
    const errServeur = h('div', { class: 'err', role: 'alert' }), facade = window.ArchRegles.portsDe(c, id), sansNumero = facade.cables.filter(x => x.port == null);
    const f = h('form', { class: 'eform', id: 'formServeur', onsubmit: ev => {
      ev.preventDefault(); const v = lire(f); errServeur.textContent = '';
      const np = v.ports === '' ? null : Math.round(+v.ports), pris = window.ArchRegles.portsDe(c, id);
      if (np != null && (!(np >= 0) || np > 512)) { errServeur.textContent = 'Nombre de ports : entre 0 et 512.'; return; }
      if (np != null && (np < pris.occupes || [...pris.pris.keys()].some(x => x > np))) { errServeur.textContent = `Impossible : ${pris.occupes} port(s) sont déjà câblés sur cet équipement. Retirez d’abord des câbles.`; return; }
      modifier(c2 => {
        const S2 = c2.PHYS[id], p2 = physDe(c2).S[id];
        S2.name = v.name.trim() || S2.name; S2.sub = v.sub.trim(); if (c2.TIER[v.tier]) S2.tier = v.tier;
        S2.type = v.type || 'serveur'; if (np == null) delete S2.ports; else S2.ports = np;
        if (v.modele.trim()) S2.modele = v.modele.trim(); else delete S2.modele;
        // Place dans la baie : vide = rangement automatique. La hauteur ne vaut que pour un serveur ou un stockage.
        const pu = Math.round(+v.position); if (v.position !== '' && pu >= 1 && pu <= 52) S2.position = pu; else delete S2.position;
        const hu = Math.round(+v.u); if (hu >= 2 && hu <= 4) S2.u = hu; else delete S2.u;
        if (v.baie && (c2.BAIES || []).some(b => b.id === v.baie)) S2.baie = v.baie; else if (v.baie !== undefined) delete S2.baie;
        const ns = Math.round(+v.sfp); if (v.sfp !== '' && v.sfp !== undefined && ns >= 0 && ns <= 4) S2.sfp = ns; else delete S2.sfp;
        void p2;
        S2.rows = v.rows.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf('|'); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
        const local = v.local.split('\n').map(l => l.trim()).filter(Boolean);
        if (local.length) S2.local = local; else delete S2.local;
        ajusterVue(c2);
      });
    } },
      h('h3', null, 'Équipement'),
      section('equip.identite', 'Identité', S.name + ' · ' + (window.AtlasPhysique.TYPES[S.type || 'serveur'] || 'Serveur'),
        champ('Nom', 'name', S.name, { maxLength: 60 }), champ('Sous-titre', 'sub', S.sub, { maxLength: 80 }),
        champ('Modèle (facultatif)', 'modele', S.modele || '', { maxLength: 60 }),
        liste('Type d’équipement (choisit la façade)', 'type', Object.entries(window.AtlasPhysique.TYPES), S.type || 'serveur'),
        liste('Couche (couleur)', 'tier', couches, S.tier)),
      (() => { const r = window.AtlasPhysique.resume(c, id), B = Array.isArray(c.BAIES) && c.BAIES.length > 1 ? c.BAIES : null, haut = (S.type === 'serveur' || S.type === 'stockage' || !S.type || S.type === 'autre');
        return section('equip.baie', 'Place dans la baie', r && r.position ? r.position.texte + (r.position.auto ? ' · automatique' : '') : 'hors baie',
          B ? liste('Baie', 'baie', B.map(b => [b.id, b.nom || b.id]), S.baie || B[0].id) : null,
          champ('Position : unité basse (vide = rangement automatique)', 'position', S.position == null ? '' : S.position, { type: 'number', min: 1, max: 52, step: 1 }),
          haut ? champ('Hauteur en U (1 à 4)', 'u', S.u || (S.type === 'stockage' ? 2 : 1), { type: 'number', min: 1, max: 4, step: 1 }) : null,
          S.type === 'switch' ? champ('Cages SFP+ (0 à 4, vide = selon le nombre de ports)', 'sfp', S.sfp == null ? '' : S.sfp, { type: 'number', min: 0, max: 4, step: 1 }) : null); })(),
      section('equip.ports', 'Ports', facade.total ? facade.occupes + ' pris sur ' + facade.total + (facade.sature ? ' · plus de port libre' : '') : (facade.occupes ? compter(facade.occupes, 'câble') : 'nombre inconnu'),
        champ('Nombre de ports réseau (vide si inconnu)', 'ports', S.ports == null ? '' : S.ports, { type: 'number', min: 0, max: 512, step: 1 }), errServeur,
        facade.total ? [h('div', { class: 'eports', id: 'facadePorts', role: 'list', 'aria-label': 'Face avant : ' + facade.occupes + ' port(s) pris sur ' + facade.total },
          Array.from({ length: Math.min(facade.total, 96) }, (_, i) => { const cab = facade.cables.find(x => x.port === i + 1) || sansNumero[facade.libres.indexOf(i + 1)]; const txt = 'Port ' + (i + 1) + (cab ? ' : câblé vers ' + nomDe(cab.autre) + (cab.portAutre != null ? ', port ' + cab.portAutre : '') + (cab.port == null ? ' (numéro de port non précisé)' : '') : ' : libre'); return h('span', { class: 'eport' + (cab ? ' pris' : ''), role: 'listitem', title: txt, 'aria-label': txt }, cab ? '●' : '', h('small', { 'aria-hidden': 'true' }, String(i + 1))); })),
          h('p', null, '● port câblé, cadre pointillé : port libre.' + (facade.total > 96 ? ' Seuls les 96 premiers ports sont dessinés.' : ''))] : null),
      section('equip.fiche', 'Fiche', compter((S.rows || []).length, 'ligne'),
        zoneTexte('Lignes de la fiche (une par ligne : libellé | détail)', 'rows', (S.rows || []).map(r => r[0] + ' | ' + r[1]).join('\n')),
        zoneTexte('Flux locaux au serveur (un par ligne)', 'local', (S.local || []).join('\n'))),
      h('div', { class: 'rang' },
        h('button', { class: 'tool danger', type: 'button', id: 'btnSupprServeur', onclick: () => { if (!confirm('Supprimer le serveur « ' + S.name + ' » et ses liens ?')) return; physSel = null; modifier(c2 => { const L2 = physDe(c2); delete c2.PHYS[id]; delete L2.S[id]; L2.liens = L2.liens.filter(l => l.a !== id && l.b !== id); ajusterVue(c2); }); } }, 'Supprimer le serveur')));
    surPlace(f);
    const miens = L.liens.map((l, i) => [l, i]).filter(([l]) => l.a === id || l.b === id);
    const autres = Object.keys(L.S).filter(x => x !== id).map(x => [x, nomDe(x)]);
    const err = h('div', { class: 'err', role: 'alert', id: 'errLienPhys' });
    // Un câble va d'un port précis à un port précis. Les listes ne proposent que les ports encore libres de chaque façade.
    const Ph = window.AtlasPhysique, libres = x => Ph.portsLibres(c, x);
    const optionsPorts = x => [['', 'Premier port libre'], ...libres(x)];
    const selAutre = h('select', { name: 'autre' }, autres.map(([v, l]) => h('option', { value: v }, l)));
    const selPb = h('select', { name: 'pb' });
    const etat = h('p', { id: 'etatPorts' });
    const maj = () => {
      selPb.replaceChildren(...optionsPorts(selAutre.value).map(([v, l]) => h('option', { value: v }, l)));
      const dire = (nom, x) => `${nom} : ${libres(x).length} port(s) libre(s)`;
      etat.textContent = dire(S.name, id) + ' · ' + dire(nomDe(selAutre.value), selAutre.value);
    };
    selAutre.addEventListener('change', maj);
    const libelle = (x, p) => { if (p == null || p === '') return ''; const r = Ph.resoudre ? Ph.portsDe(c, x) : {}; const k = Object.keys(r).find(q => q === String(p).toLowerCase()) || Object.keys(r)[+p - 1]; return ' ' + (r[k] || p); };
    const texteLien = l => l.k === 'cable' ? `${nomDe(l.a)}${libelle(l.a, l.pa)} ↔ ${nomDe(l.b)}${libelle(l.b, l.pb)}${l.type && l.type !== 'cuivre' ? ' · ' + Ph.TYPES_CABLE[l.type] : ''}` : `${nomDe(l.a)} → ${nomDe(l.b)} (ancien lien, non dessiné)`;
    const port = v => (/^\d+$/.test(v) ? +v : v);
    const lien = h('form', { class: 'eform', id: 'formLienPhys', onsubmit: ev => {
      ev.preventDefault(); const v = lire(lien); err.textContent = '';
      // On ne branche pas s'il n'y a plus de port.
      const plein = (nom, x, choisi) => { const L2 = libres(x); return (choisi ? !L2.some(([k]) => k === choisi) : !L2.length) ? `Plus de port libre sur ${nom}. Libérez un port ou ajoutez un équipement.` : ''; };
      const m = plein(S.name, id, v.pa) || plein(nomDe(v.autre), v.autre, v.pb);
      if (m) { err.textContent = m; return; }
      modifier(c2 => { const n = { a: id, b: v.autre, k: 'cable' }; if (v.pa) n.pa = port(v.pa); if (v.pb) n.pb = port(v.pb); if (v.type && v.type !== 'cuivre') n.type = v.type; if (v.note.trim()) n.note = v.note.trim(); if (v.longueur.trim()) n.longueur = v.longueur.trim(); physDe(c2).liens.push(n); });
    } },
      h('h3', null, 'Câbles de cet équipement'),
      miens.length ? miens.map(([l, i]) => h('span', { class: 'epuce' }, texteLien(l), h('button', { type: 'button', title: 'Retirer ce câble', 'aria-label': 'Retirer le câble ' + texteLien(l), onclick: () => modifier(c2 => { physDe(c2).liens.splice(i, 1); }) }, '✕'))) : h('p', null, 'Aucun câble.'),
      autres.length ? [h('label', null, 'Relier à', selAutre), etat,
        liste('Port sur ' + S.name, 'pa', optionsPorts(id), ''), h('label', null, 'Port sur l’autre équipement', selPb),
        liste('Type de câble', 'type', Object.entries(Ph.TYPES_CABLE), 'cuivre'),
        champ('Usage du câble (facultatif)', 'note', '', { maxLength: 120 }), champ('Longueur (facultatif)', 'longueur', '', { maxLength: 20, placeholder: 'Ex. 2 m' }), err,
        h('div', { class: 'rang' }, h('button', { class: 'tool actif', type: 'submit', id: 'btnAjoutLienPhys' }, 'Ajouter le câble'))] : null);
    if (autres.length) maj();
    return h('div', null, f, lien);
  }
  function formulairePareFeu(c, id) {
    const L = physDe(c), F = c.FWRULES[id], fb = L.FB.find(x => x.id === id);
    if (!F) return h('div');
    const regles = (F.segs || []).map(sg => '# ' + sg.h + '\n' + (sg.rules || []).join('\n')).join('\n');
    const f = h('form', { class: 'eform', id: 'formPareFeu', onsubmit: ev => {
      ev.preventDefault(); const v = lire(f);
      modifier(c2 => {
        const F2 = c2.FWRULES[id], fb2 = physDe(c2).FB.find(x => x.id === id);
        F2.name = v.name.trim() || F2.name; F2.sub = v.sub.trim(); F2.note = v.note.trim();
        if (fb2) fb2.t = v.t.trim() || fb2.t;
        const segs = []; let cur = null;
        v.regles.split('\n').map(l => l.trim()).filter(Boolean).forEach(l => { if (l.startsWith('#')) { cur = { h: l.replace(/^#+\s*/, ''), rules: [] }; segs.push(cur); } else { if (!cur) { cur = { h: 'Règles', rules: [] }; segs.push(cur); } cur.rules.push(l); } });
        F2.segs = segs;
      });
    } },
      h('h3', null, 'Pare-feu'),
      champ('Nom', 'name', F.name, { maxLength: 60 }), fb ? champ('Libellé sur le schéma', 't', fb.t, { maxLength: 60 }) : h('input', { type: 'hidden', name: 't', value: '' }),
      champ('Sous-titre', 'sub', F.sub, { maxLength: 120 }),
      zoneTexte('Règles (une par ligne ; une ligne qui commence par # ouvre une section ; « cible — usage » sépare les deux colonnes)', 'regles', regles),
      zoneTexte('Note', 'note', F.note),
      h('div', { class: 'rang' },
        h('button', { class: 'tool danger', type: 'button', id: 'btnSupprPareFeu', onclick: () => { if (!confirm('Supprimer le pare-feu « ' + F.name + ' » ?')) return; physSel = null; modifier(c2 => { const L2 = physDe(c2); L2.FB = L2.FB.filter(x => x.id !== id); if (!(c2.E || []).some(e => e.fw === id)) delete c2.FWRULES[id]; ajusterVue(c2); }); } }, 'Supprimer le pare-feu')));
    return surPlace(f);
  }
  function deplacerPhys(P, quoi, x, y) {
    modifier(c => { const L = physDe(c); if (quoi.startsWith('fw:')) { const f = L.FB.find(z => z.id === quoi.slice(3)); if (f) { f.x = x; f.y = y; } } else if (L.S[quoi]) { L.S[quoi].cx = x; L.S[quoi].cy = y; } ajusterVue(c); }, { redessiner: false });
  }

  // ---------- Gestes faits directement sur le schéma ----------
  // Plier un trait : ses points de passage (ou aucun).
  function plier(P, cle, via) {
    modifier(c => { const e = c.E.find(x => cleDe(x) === cle); if (!e) return; if (via && via.length) e.via = via.map(p => [p[0], p[1]]); else delete e.via; });
  }
  // Tirer un lien d'une carte à l'autre : le lien est créé puis sélectionné, son formulaire s'ouvre pour préciser le port.
  function relier(P, s, t) {
    const b = lireBrouillon(racineDe(P)), c0 = b && cibleDe(P, b.contenu);
    if (c0 && c0.E.some(e => e.s === s && e.t === t)) { selectionner(s + '>' + t); relancer(); return; }
    selectionner(s + '>' + t);
    modifier(c => { const cat = ((c.filtres || []).find(f => f.cats && f.cats.length) || { cats: [] }).cats[0] || (c.E[0] && c.E[0].c) || 'flux'; c.E.push({ s, t, c: cat, p: '—', r: '' }); });
  }
  // Double-clic dans le vide : un composant à cet endroit, dans la couche dont la bande contient le point.
  function ajouterIci(P, x, y) {
    modifier(c => {
      const bande = (c.BANDS || []).find(b => y >= b.y0 && y <= b.y1), t = bande ? bande.t : Object.keys(c.TIER)[0];
      if (!t) return;
      let k = 1; while (c.N.some(n => n.id === 'N' + k)) k++;
      c.N.push({ id: 'N' + k, l: 'Nouveau composant', s: 'à décrire', t, x, y, w: 170 });
      c.D = c.D || {}; c.D['N' + k] = { role: '', flux: '', note: '' };
      rangerDansArch(c, 'N' + k, t);
      selectionner('N' + k);
    });
  }

  // Éditeur de simulation : un clic sur le schéma agit sur l'étape choisie. Lien : allumé ou éteint. Carte : en alerte ou non.
  function clicSimulation(P, quoi) {
    if (!scnEdition) return false;
    const b = lireBrouillon(racineDe(P)), c = b && cibleDe(P, b.contenu), sc = c && c.SCN && c.SCN[scnEdition];
    if (!sc || !(sc.steps || []).length) return false;
    const i = Math.max(0, Math.min(etapeActive, sc.steps.length - 1)), k = scnEdition;
    modifier(c2 => { const st = c2.SCN[k].steps[i];
      if (quoi.flux) { st.e = st.e || []; st.e = st.e.includes(quoi.flux) ? st.e.filter(x => x !== quoi.flux) : [...st.e, quoi.flux]; }
      if (quoi.noeud) { const n = st.n || []; const suite = n.includes(quoi.noeud) ? n.filter(x => x !== quoi.noeud) : [...n, quoi.noeud]; if (suite.length) st.n = suite; else delete st.n; } });
    annoncer(quoi.flux ? 'Lien ' + (((cibleDe(P, lireBrouillon(racineDe(P)).contenu).SCN[k].steps[i].e) || []).includes(quoi.flux) ? 'allumé' : 'éteint') + ' à l’étape ' + (i + 1) : 'Alerte modifiée à l’étape ' + (i + 1));
    return true;
  }

  // Renommer sur place : un champ posé sur la carte. Entrée valide, Échap annule, quitter le champ valide.
  function renommerSurPlace(P, id) {
    const scene = document.getElementById('viewFlux'), g = document.querySelector('#svg .node[data-id="' + CSS.escape(id) + '"]');
    const b = lireBrouillon(racineDe(P)), c = b && cibleDe(P, b.contenu), n = c && c.N.find(m => m.id === id);
    if (!scene || !g || !n) return;
    document.querySelectorAll('.renomme').forEach(x => x.remove());
    const r = g.querySelector('rect.box').getBoundingClientRect(), s0 = scene.getBoundingClientRect();
    let fini = false;
    const champNom = h('input', { class: 'renomme', id: 'renommeCarte', value: n.l, maxLength: 60, 'aria-label': 'Nom de la carte' });
    Object.assign(champNom.style, { left: (r.left - s0.left + scene.scrollLeft) + 'px', top: (r.top - s0.top + scene.scrollTop + r.height / 2 - 15) + 'px', width: Math.max(120, r.width) + 'px', height: '30px' });
    const finir = garder => { if (fini) return; fini = true; const v = champNom.value.trim(); champNom.remove();
      if (garder && v && v !== n.l) { selectionner(id); modifier(c2 => { const m = c2.N.find(x => x.id === id); if (m) m.l = v; }); annoncer('Carte renommée : ' + v); }
      const carte = document.querySelector('#svg .node[data-id="' + CSS.escape(id) + '"]'); if (carte) carte.focus(); };
    champNom.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); finir(true); } else if (ev.key === 'Escape') { ev.preventDefault(); finir(false); } });
    champNom.addEventListener('blur', () => finir(true));
    ['pointerdown', 'click', 'dblclick'].forEach(t => champNom.addEventListener(t, ev => ev.stopPropagation()));
    scene.appendChild(champNom); champNom.focus(); champNom.select();
  }

  // Appelé par le moteur à la fin d'un glisser-déposer : pas besoin de tout redessiner.
  function deplacer(P, id, x, y) {
    modifier(c => { const n = c.N.find(m => m.id === id); if (n) { n.x = x; n.y = y; } }, { redessiner: false });
  }

  // Sélection multiple : un seul pas d'annulation pour tout le groupe.
  function deplacerGroupe(P, positions) {
    modifier(c => positions.forEach(q => { const n = c.N.find(m => m.id === q.id); if (n) { n.x = q.x; n.y = q.y; } }));
  }
  function supprimerGroupe(P, ids) {
    selectionner(null);
    modifier(c => ids.forEach(id => retirerNoeud(c, id)));
  }

  // ---------- Dupliquer, copier, coller ----------
  // Un lot : des cartes, leurs fiches, et les liens qui relient deux cartes du lot.
  let presse = null, collages = 0;
  function lotDe(c, ids) {
    const pris = new Set(ids), noeuds = (c.N || []).filter(n => pris.has(n.id));
    if (!noeuds.length) return null;
    return propre({ noeuds, fiches: Object.fromEntries(noeuds.map(n => [n.id, (c.D || {})[n.id] || null])), liens: (c.E || []).filter(e => pris.has(e.s) && pris.has(e.t)),
      couches: Object.fromEntries(noeuds.map(n => [n.id, ((c.TIER || {})[n.t] || {}).n || ''])) });
  }
  // Pose un lot dans le diagramme, décalé. Renvoie les identifiants créés. La couche est retrouvée par son nom, sinon c'est la première.
  function poserLot(c, lot, pas) {
    const nouveaux = new Map(), W = (c.view && c.view.w) || 1240, H = (c.view && c.view.h) || 600;
    const coucheDe = n => { if (c.TIER[n.t] && (c.TIER[n.t].n || '') === (lot.couches[n.id] || c.TIER[n.t].n || '')) return n.t; const k = Object.keys(c.TIER).find(t => (c.TIER[t].n || '') === lot.couches[n.id]); return k || (c.TIER[n.t] ? n.t : Object.keys(c.TIER)[0]); };
    const noms = new Set(c.N.map(n => n.l));
    lot.noeuds.forEach(n => {
      let k = 1; while (c.N.some(m => m.id === 'N' + k)) k++;
      const id = 'N' + k, t = coucheDe(n); if (!t) return;
      let nom = n.l, i = 2; while (noms.has(nom)) nom = (n.l + ' ' + i++).slice(0, 60); noms.add(nom);
      const copie = Object.assign({}, n, { id, l: nom, t, x: Math.max(60, Math.min(W - 60, n.x + pas)), y: Math.max(30, Math.min(H - 30, n.y + pas)) });
      c.N.push(copie); nouveaux.set(n.id, id);
      c.D = c.D || {}; c.D[id] = Object.assign({ role: '', flux: '', note: '' }, lot.fiches[n.id] || {});
      rangerDansArch(c, id, t);
    });
    lot.liens.forEach(e => { const s2 = nouveaux.get(e.s), t2 = nouveaux.get(e.t); if (!s2 || !t2) return; const copie = Object.assign({}, e, { s: s2, t: t2 }); if (Array.isArray(e.via)) copie.via = e.via.map(p => [p[0] + pas, p[1] + pas]); c.E.push(copie); });
    return [...nouveaux.values()];
  }
  // Après la pose, les copies sont sélectionnées : on peut les glisser tout de suite.
  function selectionnerCopies(P, ids) {
    if (ids.length > 1) { window.__multi = { slug: P.slug, ids: new Set(ids) }; selectionner(null); } else if (ids.length === 1) { window.__multi = { slug: P.slug, ids: new Set() }; selectionner(ids[0]); }
  }
  function dupliquer(P, ids) {
    let crees = [];
    modifier(c => { const lot = lotDe(c, ids); if (lot) { crees = poserLot(c, lot, 24); selectionnerCopies(P, crees); } });
    return crees.length;
  }
  function copier(P, ids) {
    const b = lireBrouillon(racineDe(P)), c = cibleDe(P, b ? b.contenu : SOURCES.get(racineDe(P)).contenu);
    presse = c ? lotDe(c, ids) : null; collages = 0;
    return presse ? presse.noeuds.length : 0;
  }
  function coller(P) {
    if (!presse) return 0;
    let crees = []; collages++;
    modifier(c => { crees = poserLot(c, presse, 24 * collages); selectionnerCopies(P, crees); });
    return crees.length;
  }

  window.AtlasEditeur = { lancer, actif, peutModifier, panneau, deplacer, deplacerGroupe, supprimerGroupe, deplacerPhys, plier, relier, ajouterIci, renommerSurPlace, clicSimulation, dupliquer, copier, coller };
})();
