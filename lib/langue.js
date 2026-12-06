/* Atlas — langue de l'interface : français (par défaut) ou anglais.
   Le code et les textes restent écrits en français. En anglais, ce fichier traduit la page à l'affichage :
   textes, infobulles, libellés d'accessibilité, boîtes de dialogue, puis tout ce qui s'ajoute ensuite.
   Le dictionnaire (lib/langue-en.js) n'est chargé qu'en anglais. Le contenu des diagrammes n'est jamais modifié.
   Même fichier pour le navigateur (window.AtlasLangue) et Node (tests). */
(function (racine, fabrique) {
  const API = fabrique(racine);
  if (typeof module === 'object' && module.exports) module.exports = API;
  else racine.AtlasLangue = API;
})(typeof self !== 'undefined' ? self : this, function (racine) {
  'use strict';
  const CLE = 'atlas.langue', LANGUES = { fr: 'Français', en: 'English' };
  const ATTRIBUTS = ['title', 'aria-label', 'placeholder', 'alt', 'aria-description', 'aria-roledescription'];
  // Ces zones portent le contenu des personnes (noms de cartes, notes, saisies) : on n'y touche pas.
  // Inspecteur : couche, nom, sous-titre, textes et liens d'une carte ; légende des couches ; liste des diagrammes.
  const EXCLUS = 'script,style,textarea,code,pre,[contenteditable="true"],[translate="no"],.notranslate,#svg,'
    + '.ptier,.pname:not([id]),.psub,.ptxt,.pnote,.fp,.fr,.legend .li,#projSel option';
  const espace = s => String(s).replace(/\s+/g, ' ').trim();

  // La langue choisie sur ce navigateur ; le français tant que personne n'a choisi.
  function choisie() {
    try { const v = racine.localStorage && racine.localStorage.getItem(CLE); if (LANGUES[v]) return v; } catch (e) { /* stockage bloqué */ }
    return 'fr';
  }

  // Le traducteur : correspondance exacte d'abord, puis les morceaux de phrase connus (les plus longs d'abord).
  function traducteur(dico) {
    const exact = new Map(), morceaux = [], modeles = [];
    Object.keys(dico || {}).forEach(k => {
      const fr = espace(k), en = dico[k];
      if (!fr || typeof en !== 'string' || !en.trim() || en === k) return;
      // Modèle à trous : {} garde un nom tel quel, {n} un nombre, {t} un texte à traduire à son tour.
      if (/\{[nt]?\}/.test(fr)) { modeles.push(modele(fr, en)); return; }
      exact.set(fr, en);
      // Un morceau n'est cherché à l'intérieur d'un texte que s'il est assez long pour ne pas toucher un nom propre.
      if (fr.length >= 14 && /\s/.test(fr)) morceaux.push(fr);
    });
    morceaux.sort((a, b) => b.length - a.length);
    // Les modèles les plus précis (le plus de texte fixe) passent d'abord.
    modeles.sort((a, b) => b.fixe - a.fixe);
    const motif = morceaux.length ? new RegExp(morceaux.map(m => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') : null;
    function texte(s) {
      if (typeof s !== 'string' || !/[A-Za-zÀ-ÿ]/.test(s)) return s;
      const t = espace(s); if (!t) return s;
      const debut = s.match(/^\s*/)[0], fin = s.match(/\s*$/)[0];
      if (exact.has(t)) return debut + exact.get(t) + fin;
      // Symbole en tête (« ✕ Fermer », « ＋ Ajouter ») : on traduit le reste.
      const sym = t.match(/^([^\sA-Za-zÀ-ÿ0-9«"“(]+)\s*(.+)$/);
      if (sym && exact.has(sym[2])) return debut + sym[1] + ' ' + exact.get(sym[2]) + fin;
      for (const m of modeles) {
        const r = m.re.exec(t); if (!r) continue;
        const valeurs = m.trous.map((sorte, i) => (sorte === 't' ? texte(r[i + 1]) : r[i + 1]));
        return debut + m.remplir(valeurs) + fin;
      }
      // Libellé composé (« Statut : à confirmer », « 3 cartes · 2 liens ») : chaque morceau connu est traduit.
      const parts = t.split(/( : | · | — )/);
      if (parts.length > 1 && parts.some((x, i) => i % 2 === 0 && exact.has(x))) {
        const r = parts.map((x, i) => i % 2 ? x.replace(' : ', ': ') : exact.has(x) ? exact.get(x) : x).join('');
        return debut + r + fin;
      }
      if (!motif) return s;
      let change = false;
      const r = t.replace(motif, m => { change = true; return exact.get(m); });
      return change ? debut + r + fin : s;
    }
    return { texte, taille: exact.size + modeles.length };
  }

  // Prépare un modèle : « Monter « {} » » devient une expression régulière.
  // Dans la traduction, les trous sont pris dans l'ordre ; {0}, {n1}, {t2} désignent un trou par son rang.
  function modele(fr, en) {
    const trous = [];
    const src = fr.split(/(\{[nt]?\})/).map((x, i) => {
      if (i % 2 === 0) return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const sorte = x.slice(1, -1); trous.push(sorte);
      return sorte === 'n' ? '(\\d+(?:[.,]\\d+)?)' : '(.+?)';
    }).join('');
    return {
      re: new RegExp('^' + src + '$'), trous, fixe: fr.replace(/\{[nt]?\}/g, '').length,
      remplir(valeurs) { let k = 0; return en.replace(/\{[nt]?(\d*)\}/g, (x, rang) => valeurs[rang === '' ? k++ : +rang]); }
    };
  }

  // Traduit un nœud et ses descendants, en place. Ne réécrit que ce qui change.
  function traduireNoeud(noeud, tr) {
    if (!noeud) return;
    const doc = noeud.ownerDocument || noeud;
    const exclu = el => !!(el && el.closest && el.closest(EXCLUS));
    if (noeud.nodeType === 3) { if (!exclu(noeud.parentElement)) { const n = tr.texte(noeud.nodeValue); if (n !== noeud.nodeValue) noeud.nodeValue = n; } return; }
    if (noeud.nodeType !== 1 && noeud.nodeType !== 9 && noeud.nodeType !== 11) return;
    const element = el => {
      if (exclu(el)) return;
      for (const a of ATTRIBUTS) if (el.hasAttribute(a)) { const v = el.getAttribute(a), n = tr.texte(v); if (n !== v) el.setAttribute(a, n); }
      if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) && el.value) { const n = tr.texte(el.value); if (n !== el.value) el.value = n; }
    };
    if (noeud.nodeType === 1) element(noeud);
    if (noeud.querySelectorAll) noeud.querySelectorAll('*').forEach(element);
    const parcours = doc.createTreeWalker(noeud, 4 /* NodeFilter.SHOW_TEXT */);
    for (let t = parcours.nextNode(); t; t = parcours.nextNode()) {
      if (exclu(t.parentElement)) continue;
      const n = tr.texte(t.nodeValue); if (n !== t.nodeValue) t.nodeValue = n;
    }
  }

  // Met la page en anglais : premier passage, puis observation des changements, boîtes de dialogue du navigateur, titre.
  function activer(dico) {
    const doc = racine.document, tr = traducteur(dico);
    doc.documentElement.lang = 'en';
    const tout = () => { traduireNoeud(doc.body, tr); const t = tr.texte(doc.title); if (t !== doc.title) doc.title = t; };
    tout();
    new racine.MutationObserver(liste => {
      for (const m of liste) {
        if (m.type === 'childList') m.addedNodes.forEach(n => traduireNoeud(n, tr));
        else if (m.type === 'characterData') traduireNoeud(m.target, tr);
        else if (m.type === 'attributes' && m.target.nodeType === 1) traduireNoeud(m.target, tr);
      }
    }).observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTS });
    const titre = doc.querySelector('title');
    if (titre) new racine.MutationObserver(() => { const t = tr.texte(doc.title); if (t !== doc.title) doc.title = t; }).observe(titre, { childList: true });
    ['alert', 'confirm', 'prompt'].forEach(f => { const o = racine[f]; if (typeof o === 'function') racine[f] = (msg, ...r) => o.call(racine, tr.texte(String(msg == null ? '' : msg)), ...r); });
    return tr;
  }

  // Au chargement : rien en français ; en anglais, la page est masquée le temps de charger le dictionnaire (1,5 s au plus).
  function demarrer() {
    if (!racine.document || choisie() !== 'en') return;
    const doc = racine.document, racineHtml = doc.documentElement;
    racineHtml.lang = 'en'; racineHtml.classList.add('langue-attente');
    const montrer = () => racineHtml.classList.remove('langue-attente');
    const garde = racine.setTimeout(montrer, 1500);
    const pret = () => {
      try { if (racine.AtlasLangueEN) activer(racine.AtlasLangueEN); } finally { racine.clearTimeout(garde); montrer(); }
    };
    // Dictionnaire déjà présent (page autonome exportée) : rien à charger.
    if (racine.AtlasLangueEN) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', pret); else pret(); return; }
    const s = doc.createElement('script');
    s.src = (doc.currentScript && doc.currentScript.src ? doc.currentScript.src.replace(/langue\.js(\?.*)?$/, 'langue-en.js') : 'lib/langue-en.js');
    s.onload = () => (doc.readyState === 'loading' ? doc.addEventListener('DOMContentLoaded', pret) : pret());
    s.onerror = () => { racine.clearTimeout(garde); montrer(); };
    doc.head.appendChild(s);
  }

  // Change de langue : le choix est gardé sur ce navigateur, puis la page est rechargée.
  function changer(l) { try { racine.localStorage.setItem(CLE, l); } catch (e) { /* stockage bloqué */ } racine.location.reload(); }
  // Le bouton de bascule : il propose l'autre langue, écrite dans cette langue.
  function bouton(classe, id) {
    const doc = racine.document, autre = choisie() === 'en' ? 'fr' : 'en';
    const b = doc.createElement('button');
    b.type = 'button'; b.className = classe || 'abtn'; b.id = id || 'btnLangue'; b.lang = autre;
    b.setAttribute('translate', 'no');
    b.title = autre === 'en' ? 'Switch the interface to English' : 'Passer l’interface en français';
    b.textContent = autre === 'en' ? 'EN · English' : 'FR · Français';
    b.addEventListener('click', () => changer(autre));
    return b;
  }

  if (racine.document) demarrer();
  return { choisie, changer, bouton, traducteur, traduireNoeud, activer, LANGUES, CLE };
});
