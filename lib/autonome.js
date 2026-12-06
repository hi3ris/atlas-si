/* Atlas — page HTML autonome : un seul fichier, lisible hors ligne, sans serveur.
   La page d'Atlas, ses scripts et ses polices y sont recopiés ; le diagramme courant y est écrit.
   Rien n'y renvoie vers l'instance : ni compte, ni jeton, ni adresse d'API. */
(function (racine, fabrique) {
  const API = fabrique();
  if (typeof module === 'object' && module.exports) module.exports = API;
  else racine.AtlasAutonome = API;
})(typeof self !== 'undefined' ? self : this, function () {
  // Scripts propres au site servi : connexion, démonstration. Ils n'ont pas leur place dans le fichier.
  const RETIRES = ['lib/client.js', 'projets/demo.js', 'lib/globe.js', 'lib/autonome.js'];
  // Un script recopié dans la page ne doit pas fermer sa balise par erreur.
  const enLigne = code => String(code).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  // Données du diagramme : JSON sûr dans une balise script (pas de </script>, pas de séparateurs de ligne JS).
  const donnees = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

  // Liste des fichiers à récupérer : scripts et polices cités par la page.
  function ressources(html) {
    const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]).filter(s => !RETIRES.includes(s));
    const polices = [...new Set([...html.matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)].map(m => m[1]))];
    return { scripts, polices };
  }

  // projet : le diagramme (champs du format Atlas). fichiers : { 'lib/x.js': texte, 'fonts/y.woff2': 'data:…' }.
  // options.anglais : recopier aussi le dictionnaire anglais, pour garder l'interface en anglais.
  function construire(html, projet, fichiers, options) {
    const o = options || {};
    const propre = {};
    Object.keys(projet || {}).forEach(k => { if (k !== '_serveur' && k !== '_local' && k !== '_parent') propre[k] = projet[k]; });
    propre.slug = String(propre.slug || 'diagramme').replace(/[^\w-]/g, '-').slice(0, 60) || 'diagramme';
    const manque = [];
    let page = String(html)
      // Le fichier n'a pas d'adresse : on retire ce qui n'a de sens qu'en ligne.
      .replace(/<meta property="og:[^>]*>\s*/g, '').replace(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>\s*/g, '')
      .replace(/url\((fonts\/[^)]+\.woff2)\)/g, (m, f) => fichiers[f] ? 'url(' + fichiers[f] + ')' : (manque.push(f), m))
      .replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
        if (src === 'projets/demo.js') return '<script>window.PROJETS=[' + donnees(propre) + '];window.ATLAS_AUTONOME=true;</script>';
        if (RETIRES.includes(src)) return '';
        if (fichiers[src] == null) { manque.push(src); return ''; }
        const avant = src === 'lib/langue.js' && o.anglais && fichiers['lib/langue-en.js'] ? '<script>' + enLigne(fichiers['lib/langue-en.js']) + '</script>\n' : '';
        return avant + '<script>' + enLigne(fichiers[src]) + '</script>';
      })
      // Démarrage sans serveur : comme une page ouverte depuis le disque.
      .replace('<script>AtlasClient.demarrer();</script>', '<script>(window.AtlasEditeur ? AtlasEditeur.lancer() : demarrerAtlas());</script>');
    if (manque.length) throw new Error('Fichiers introuvables : ' + manque.join(', '));
    if (!/window\.PROJETS=\[/.test(page)) throw new Error('Page d’Atlas non reconnue.');
    const titre = String(propre.nom || 'Diagramme').replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'));
    page = page.replace(/<title>[^<]*<\/title>/, '<title>' + titre + ' · Atlas</title>');
    return page.replace('<head>', '<head>\n<!-- Page autonome exportée d’Atlas (AGPL-3.0, https://github.com/hi3ris/atlas-si). Elle s’ouvre hors ligne. -->');
  }

  return { ressources, construire, RETIRES };
});
