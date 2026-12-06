// Lit un dépôt de code et en tire un schéma : les dossiers du code deviennent des cartes, leurs imports des liens.
// Les services cités par le code (PostgreSQL, Redis, S3, Stripe…) deviennent des cartes, avec leur port habituel.
// Les cycles de dépendances entre dossiers vont dans « À vérifier » : leurs liens passent « à confirmer ».
// Langages lus : JavaScript et TypeScript, Python, Go. Seuls les chemins et les lignes d'import sont lus : rien d'autre n'est repris.
// Aucune dépendance.  versFeuilles(fichiers) → { feuilles, notes, nom } ; garder(chemin, taille) → le fichier mérite-t-il d'être lu ?
(function (racine) {
  'use strict';
  const G = (typeof module === 'object' && module.exports) ? require('./diagrammes.js') : racine.AtlasDiagrammes;
  const MAX_FICHIERS = 4000, MAX_TOTAL = 8 * 1024 * 1024, MAX_FICHIER = 512 * 1024, MAX_MODULES = 30;
  const IGNORES = /(^|\/)(node_modules|\.git|\.hg|\.svn|dist|build|out|coverage|vendor|third_party|__pycache__|\.venv|venv|env|\.tox|\.mypy_cache|\.pytest_cache|\.next|\.nuxt|target|bin|obj|\.idea|\.vscode|tests?|__tests__|spec|e2e|fixtures|examples?|docs?)(\/|$)/i;
  const LANGUES = { js: 'JS/TS', py: 'Python', go: 'Go' };
  const langue = c => /\.(m?js|cjs|jsx|ts|tsx|mts|cts)$/i.test(c) && !/\.d\.ts$/i.test(c) && !/\.(min|test|spec)\.[mc]?[jt]sx?$/i.test(c) ? 'js'
    : /\.py$/i.test(c) && !/(^|\/)(test_[^/]*|[^/]*_test)\.py$/i.test(c) ? 'py'
    : /\.go$/i.test(c) && !/_test\.go$/i.test(c) ? 'go' : null;
  const MANIFESTES = /(^|\/)(package\.json|go\.mod|pyproject\.toml|setup\.cfg|requirements[^/]*\.txt)$/i;
  const garder = (chemin, taille) => { const c = String(chemin || '').replace(/\\/g, '/'); return !IGNORES.test(c.replace(/^[^/]*\//, '/')) && (taille == null || taille <= MAX_FICHIER) && (!!langue(c) || MANIFESTES.test(c)); };
  const propre = s => String(s == null ? '' : s).replace(/[\/,<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  const pluriel = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');

  // Services reconnus d'après le paquet importé : nom de la carte, port habituel, couche.
  const DONNEES = 'Données et files', DEHORS = 'Services externes';
  const SERVICES = [
    [/^(pg|postgres|pg-promise|@prisma\/client|prisma|psycopg2?|psycopg|asyncpg|github\.com\/lib\/pq|github\.com\/jackc\/pgx)/, 'PostgreSQL', '5432', DONNEES],
    [/^(mysql2?|pymysql|mysqlclient|MySQLdb|github\.com\/go-sql-driver\/mysql)$/, 'MySQL', '3306', DONNEES],
    [/^(mongodb|mongoose|pymongo|motor|go\.mongodb\.org\/mongo-driver)/, 'MongoDB', '27017', DONNEES],
    [/^(redis|ioredis|@redis\/client|aioredis|github\.com\/(go-redis|redis)\/)/, 'Redis', '6379', DONNEES],
    [/^(kafkajs|kafka|confluent_kafka|aiokafka|github\.com\/(segmentio\/kafka-go|confluentinc\/confluent-kafka-go|IBM\/sarama|Shopify\/sarama))/, 'Kafka', '9092', DONNEES],
    [/^(amqplib|amqp-connection-manager|pika|aio_pika|kombu|github\.com\/(streadway|rabbitmq)\/amqp)/, 'RabbitMQ', '5672', DONNEES],
    [/^(celery)$/, 'File Celery', '6379', DONNEES],
    [/^(@elastic\/elasticsearch|elasticsearch|github\.com\/elastic\/go-elasticsearch)/, 'Elasticsearch', '9200', DONNEES],
    [/^(sqlite3|better-sqlite3)$/, 'SQLite (fichier)', '', DONNEES],
    [/^(@aws-sdk\/client-s3|minio|github\.com\/minio\/minio-go)/, 'Stockage S3', '443', DONNEES],
    [/^(boto3|botocore|aws-sdk|@aws-sdk\/|github\.com\/aws\/aws-sdk-go)/, 'AWS', '443', DEHORS],
    [/^(@google-cloud\/|google\.cloud|firebase-admin|firebase)/, 'Google Cloud', '443', DEHORS],
    [/^(@azure\/|azure)/, 'Azure', '443', DEHORS],
    [/^(stripe|github\.com\/stripe\/stripe-go)/, 'Stripe', '443', DEHORS],
    [/^(openai|github\.com\/sashabaranov\/go-openai)/, 'API OpenAI', '443', DEHORS],
    [/^(@anthropic-ai\/sdk|anthropic|github\.com\/anthropics\/anthropic-sdk-go)/, 'API Anthropic', '443', DEHORS],
    [/^(nodemailer|smtplib|github\.com\/go-mail\/|net\/smtp)/, 'Serveur SMTP', '587', DEHORS],
    [/^(@sendgrid\/|sendgrid|mailgun|postmark)/, 'Envoi de courriels', '443', DEHORS],
    [/^(twilio)/, 'Twilio', '443', DEHORS],
    [/^(@slack\/|slack_sdk|slack-sdk)/, 'Slack', '443', DEHORS],
    [/^(ldapjs|ldap3|python-ldap|ldap|github\.com\/go-ldap\/)/, 'Annuaire LDAP', '636', DEHORS],
    [/^(@sentry\/|sentry_sdk|github\.com\/getsentry\/)/, 'Sentry', '443', DEHORS],
  ];
  // Bibliothèques livrées avec le langage : ni carte, ni « tierce ».
  const STANDARD = new Set(('assert buffer child_process cluster crypto dgram dns events fs http http2 https net os path perf_hooks process querystring readline stream string_decoder timers tls tty url util v8 vm worker_threads zlib module '
    + 'abc argparse ast asyncio base64 bisect calendar collections concurrent configparser contextlib copy csv dataclasses datetime decimal enum errno functools gc getpass glob gzip hashlib heapq hmac html io ipaddress itertools json logging math mimetypes multiprocessing operator pathlib pickle platform pprint queue random re secrets select shlex shutil signal socket ssl statistics string struct subprocess sys tempfile textwrap threading time timeit traceback types typing unicodedata unittest urllib uuid warnings weakref xml zipfile zoneinfo __future__').split(' '));
  const service = paquet => { for (const [re, nom, port, couche] of SERVICES) if (re.test(paquet)) return { nom, port, couche }; return null; };

  // ---------- Lecture des imports, ligne par ligne, hors commentaires de fin ----------
  function importsJs(texte) {
    const out = [], t = texte.replace(/\/\*[\s\S]*?\*\//g, '');
    const re = /(?:^|[^.\w$])(?:import\s+(?:type\s+)?(?:[\w$*{}\s,]+\s+from\s+)?|export\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+|require\s*\(\s*|import\s*\(\s*)(['"])([^'"\n]{1,300})\1/g;
    let m; while ((m = re.exec(t))) out.push(m[2]);
    return out;
  }
  function importsPy(texte) {
    const out = [];
    texte.split('\n').forEach(l => {
      let m = /^\s*from\s+(\.*[\w.]*)\s+import\s+(.+)$/.exec(l);
      if (m) { const noms = m[2].replace(/[()#].*$/, '').split(',').map(x => x.trim().split(/\s+as\s+/)[0]).filter(x => /^\w+$/.test(x)); out.push({ base: m[1], noms }); return; }
      m = /^\s*import\s+(.+)$/.exec(l);
      if (m) m[1].replace(/#.*$/, '').split(',').forEach(x => { const n = x.trim().split(/\s+as\s+/)[0]; if (/^[\w.]+$/.test(n)) out.push({ base: n, noms: [] }); });
    });
    return out;
  }
  function importsGo(texte) {
    const out = [], t = texte.replace(/\/\*[\s\S]*?\*\//g, '');
    const bloc = /^\s*import\s*\(([\s\S]*?)\)/m.exec(t);
    if (bloc) bloc[1].split('\n').forEach(l => { for (const m of l.replace(/\/\/.*$/, '').matchAll(/"([^"]+)"/g)) out.push(m[1]); });
    t.replace(/^\s*import\s+(?:[\w.]+\s+)?"([^"]+)"/gm, (x, p) => out.push(p));
    return out;
  }

  // ---------- Chemins ----------
  const dossier = c => c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : '';
  function resoudre(base, rel) {
    const parts = (base ? base.split('/') : []);
    for (const p of rel.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
    return parts.join('/');
  }
  const paquetJs = s => s.startsWith('@') ? s.split('/').slice(0, 2).join('/') : s.split('/')[0];

  // cadre (facultatif) : { racine, profondeur } d'une lecture précédente, pour comparer deux états du même dépôt avec les mêmes cartes.
  function versFeuilles(entree, cadre) {
    let fichiers = (Array.isArray(entree) ? entree : (entree && entree.fichiers) || []).filter(f => f && typeof f.chemin === 'string' && typeof f.texte === 'string')
      .map(f => ({ chemin: f.chemin.replace(/\\/g, '/').replace(/^\.?\/+/, ''), texte: f.texte }));
    if (!fichiers.length) throw new Error('Aucun fichier : donnez la liste des fichiers du dépôt ({ chemin, texte }).');
    if (fichiers.length > MAX_FICHIERS) throw new Error('Trop de fichiers (' + MAX_FICHIERS + ' au plus). Choisissez un sous-dossier.');
    if (fichiers.reduce((n, f) => n + f.texte.length, 0) > MAX_TOTAL) throw new Error('Dépôt trop volumineux (8 Mo de code au plus). Choisissez un sous-dossier.');
    // Un dossier choisi dans le navigateur arrive avec son propre nom devant chaque chemin : on le retire.
    const tete = fichiers[0].chemin.split('/')[0];
    const nomDepot = fichiers.length > 1 && fichiers.every(f => f.chemin.startsWith(tete + '/')) ? tete : '';
    if (nomDepot) fichiers = fichiers.map(f => ({ chemin: f.chemin.slice(nomDepot.length + 1), texte: f.texte }));
    fichiers = fichiers.filter(f => garder('/' + f.chemin));
    const code = fichiers.filter(f => langue(f.chemin));
    if (!code.length) throw new Error('Aucun fichier de code lu (JavaScript, TypeScript, Python ou Go), hors dépendances et tests.');
    const notes = [];
    let nom = nomDepot;
    const pj = fichiers.find(f => f.chemin === 'package.json'); if (pj) { try { const n = JSON.parse(pj.texte).name; if (typeof n === 'string' && n) nom = n; } catch (x) { /* manifeste illisible */ } }
    const gm = fichiers.find(f => f.chemin === 'go.mod'), moduleGo = gm && (/^\s*module\s+(\S+)/m.exec(gm.texte) || [])[1];
    if (!nom && moduleGo) nom = moduleGo.split('/').pop();

    // Racine du code : le plus long dossier commun. Puis la profondeur qui donne au plus MAX_MODULES cartes.
    const dossiers = code.map(f => dossier(f.chemin).split('/').filter(Boolean));
    let racineCode = dossiers[0].slice();
    dossiers.forEach(d => { let i = 0; while (i < racineCode.length && racineCode[i] === d[i]) i++; racineCode = racineCode.slice(0, i); });
    if (cadre && Array.isArray(cadre.racine)) racineCode = cadre.racine.map(String);
    const sousRacine = d => (racineCode.every((x, i) => d[i] === x) ? d.slice(racineCode.length) : d);
    let prof = cadre && Number.isInteger(cadre.profondeur) && cadre.profondeur > 0 ? cadre.profondeur : 1;
    // On ne descend d'un niveau que s'il ajoute des cartes, sans dépasser MAX_MODULES.
    if (!(cadre && cadre.profondeur)) for (let p = 1, avant = 0; p <= 4; p++) { const n = new Set(dossiers.map(d => sousRacine(d).slice(0, p).join('/'))).size; if (n > MAX_MODULES) break; if (n > avant || p === 1) { prof = p; avant = n; } }
    const moduleDe = chemin => { const d = sousRacine(dossier(chemin).split('/').filter(Boolean)).slice(0, prof).join('/'); return d || '.'; };
    const nomRacine = racineCode.join('/');
    const libelle = m => m === '.' ? (nomRacine ? nomRacine.split('/').pop() : (nom || 'racine')) : m;

    const index = new Map(code.map(f => [f.chemin, f]));
    const modules = new Map(); // id → { fichiers: [], langues: Set }
    code.forEach(f => { const m = moduleDe(f.chemin), e = modules.get(m) || { fichiers: [], langues: new Set(), entrants: 0 }; e.fichiers.push(f.chemin); e.langues.add(LANGUES[langue(f.chemin)]); modules.set(m, e); });

    // Python : chaque fichier est un module pointé (a/b/c.py → a.b.c), depuis la racine et depuis src/.
    const pyModules = new Map();
    code.filter(f => langue(f.chemin) === 'py').forEach(f => {
      const sans = f.chemin.replace(/\.py$/, '').replace(/\/__init__$/, '');
      pyModules.set(sans.split('/').join('.'), f.chemin);
      const s = /^(src|lib|app)\//.exec(sans); if (s) pyModules.set(sans.slice(s[0].length).split('/').join('.'), f.chemin);
    });
    const trouverPy = pointe => { let p = pointe; while (p) { if (pyModules.has(p)) return pyModules.get(p); p = p.includes('.') ? p.slice(0, p.lastIndexOf('.')) : ''; } return null; };
    const EXT = ['', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.jsx', '.mts', '.cts', '/index.ts', '/index.tsx', '/index.js', '/index.mjs', '/index.jsx'];
    const trouverJs = chemin => { for (const e of EXT) { if (index.has(chemin + e)) return chemin + e; } const sans = chemin.replace(/\.[mc]?jsx?$/, ''); if (sans !== chemin) for (const e of EXT) if (index.has(sans + e)) return sans + e; return null; };
    const alias = s => /^[@~]\//.test(s) ? [racineCode.join('/'), 'src'].filter(x => x !== undefined).map(r => resoudre(r, s.slice(2))) : [];

    const liens = new Map(), servicesVus = new Map(), tiers = new Set();
    const lier = (s, t, texte, port) => { if (s === t) return; const k = s + '>' + t, e = liens.get(k) || { s, t, n: 0, texte, port }; e.n++; liens.set(k, e); };
    code.forEach(f => {
      const m = moduleDe(f.chemin), lg = langue(f.chemin), ici = dossier(f.chemin);
      const cible = (chemin, paquet) => {
        if (chemin) { const t = moduleDe(chemin); if (t !== m) { lier(m, t, 'importe'); modules.get(t).entrants++; } return; }
        const sv = paquet && service(paquet);
        if (sv) { const id = '\u0000' + sv.nom; servicesVus.set(id, sv); lier(m, id, 'utilise ' + paquet, sv.port); }
        else if (paquet && !STANDARD.has(paquet)) tiers.add(paquet);
      };
      if (lg === 'js') importsJs(f.texte).forEach(s => {
        if (s.startsWith('.')) return cible(trouverJs(resoudre(ici, s)));
        const a = alias(s).map(trouverJs).find(Boolean); if (a) return cible(a);
        if (/^node:/.test(s)) return;
        cible(null, paquetJs(s));
      });
      else if (lg === 'py') importsPy(f.texte).forEach(({ base, noms }) => {
        if (base.startsWith('.')) {
          const points = /^\.+/.exec(base)[0].length, reste = base.slice(points);
          let pkg = ici.split('/').filter(Boolean); pkg = pkg.slice(0, Math.max(0, pkg.length - (points - 1)));
          const pointe = pkg.concat(reste ? reste.split('.') : []).join('.');
          const t = noms.map(n => trouverPy(pointe + '.' + n)).find(Boolean) || trouverPy(pointe) || trouverPy(pointe.replace(/^(src|lib|app)\./, ''));
          return cible(t);
        }
        const t = noms.map(n => trouverPy(base + '.' + n)).find(Boolean) || trouverPy(base);
        cible(t, t ? null : base.split('.')[0]);
      });
      else if (lg === 'go') importsGo(f.texte).forEach(p => {
        if (moduleGo && (p === moduleGo || p.startsWith(moduleGo + '/'))) {
          const d = p.slice(moduleGo.length + 1), un = code.find(x => langue(x.chemin) === 'go' && dossier(x.chemin) === d);
          return cible(un ? un.chemin : null);
        }
        if (!p.includes('.') && !/^net\/smtp$/.test(p)) return; // bibliothèque standard
        const sv = service(p); if (sv) return cible(null, p);
        tiers.add(p.split('/').slice(0, 3).join('/'));
      });
    });

    // ---------- Cartes et liens ----------
    const formes = new Map(), traits = [];
    const enCouches = [...modules.keys()].some(id => id.includes('/'));
    for (const [id, e] of modules) {
      const L = [...e.langues].join(', ');
      formes.set(id, { nom: propre(libelle(id)), sous: pluriel(e.fichiers.length, 'fichier') + ' · ' + L, groupe: id === '.' || !enCouches ? 'Code' : propre('Code · ' + id.split('/')[0]),
        role: 'Dossier ' + (nomRacine ? nomRacine + '/' : '') + (id === '.' ? '' : id) + ' : ' + e.fichiers.slice(0, 4).map(c => c.split('/').pop()).join(', ') + (e.fichiers.length > 4 ? '…' : '') + '.' });
    }
    for (const [id, sv] of servicesVus) formes.set(id, { nom: sv.nom, sous: sv.port ? 'port ' + sv.port : '', groupe: sv.couche, role: 'Cité par le code (paquet importé). Le port est le port habituel : à confirmer.' });
    const tries = [...liens.values()].sort((a, b) => (a.t.startsWith('\u0000') - b.t.startsWith('\u0000')) || b.n - a.n);
    tries.forEach(l => traits.push({ s: l.s, t: l.t, port: l.port || '', brut: '', texte: l.texte === 'importe' ? 'importe (' + pluriel(l.n, 'import') + ')' : l.texte }));
    if (!traits.length) throw new Error('Aucun lien trouvé entre les dossiers du code : il n’y a rien à dessiner. Choisissez le dossier racine du dépôt.');

    // ---------- Cycles entre dossiers (composantes fortement connexes) ----------
    const succ = new Map(); traits.forEach(t => { if (!t.t.startsWith('\u0000')) { if (!succ.has(t.s)) succ.set(t.s, []); succ.get(t.s).push(t.t); } });
    let i = 0; const idx = new Map(), bas = new Map(), pile = [], dans = new Set(), composantes = [];
    const visiter = v => { idx.set(v, i); bas.set(v, i); i++; pile.push(v); dans.add(v);
      (succ.get(v) || []).forEach(w => { if (!idx.has(w)) { visiter(w); bas.set(v, Math.min(bas.get(v), bas.get(w))); } else if (dans.has(w)) bas.set(v, Math.min(bas.get(v), idx.get(w))); });
      if (bas.get(v) === idx.get(v)) { const c = []; let w; do { w = pile.pop(); dans.delete(w); c.push(w); } while (w !== v); if (c.length > 1) composantes.push(c); } };
    [...modules.keys()].forEach(v => { if (!idx.has(v)) visiter(v); });
    const idDe = k => 'L' + String(k + 1).padStart(2, '0');
    const aVerifier = [['Point', 'Avec qui', 'Flux', 'État']];
    composantes.forEach(c => {
      const dedans = new Set(c), ids = [];
      traits.forEach((t, k) => { if (dedans.has(t.s) && dedans.has(t.t)) ids.push(idDe(k)); });
      aVerifier.push(['Cycle de dépendances entre ' + c.map(x => libelle(x)).join(', ') + ' : ces dossiers s’importent mutuellement.', 'Équipe de développement', ids.join(', '), 'Ouvert']);
    });

    // ---------- Notes ----------
    const parLangue = {}; code.forEach(f => { const l = LANGUES[langue(f.chemin)]; parLangue[l] = (parLangue[l] || 0) + 1; });
    notes.push(pluriel(code.length, 'fichier') + ' de code lu' + (code.length > 1 ? 's' : '') + ' (' + Object.entries(parLangue).map(([l, n]) => l + ' : ' + n).join(', ') + '), regroupé' + (code.length > 1 ? 's' : '') + ' en ' + pluriel(modules.size, 'dossier') + '. Les dépendances, les tests et la documentation sont ignorés.');
    if (servicesVus.size) notes.push(pluriel(servicesVus.size, 'service') + ' reconnu' + (servicesVus.size > 1 ? 's' : '') + ' d’après les paquets importés : ' + [...servicesVus.values()].map(s => s.nom).join(', ') + '. Leurs ports sont les ports habituels.');
    if (tiers.size) notes.push(pluriel(tiers.size, 'bibliothèque') + ' tierce' + (tiers.size > 1 ? 's' : '') + ' non dessinée' + (tiers.size > 1 ? 's' : '') + '.');
    if (composantes.length) notes.push(pluriel(composantes.length, 'cycle') + ' de dépendances : voir les points ouverts.');
    const plusCites = [...modules.entries()].filter(([, e]) => e.entrants > 0).sort((a, b) => b[1].entrants - a[1].entrants).slice(0, 3);
    if (plusCites.length) notes.push('Dossiers les plus importés : ' + plusCites.map(([id, e]) => libelle(id) + ' (' + e.entrants + ')').join(', ') + '.');
    const r = G.versFeuilles(formes, traits, notes, false, 'dossier(s)');
    if (aVerifier.length > 1) r.feuilles.push({ nom: 'À vérifier', lignes: aVerifier });
    r.nom = nom || 'Dépôt de code';
    r.cadre = { racine: racineCode, profondeur: prof };
    return r;
  }

  const API = { versFeuilles, garder, service, importsJs, importsPy, importsGo, MAX_FICHIER };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasDepot = API;
})(typeof window !== 'undefined' ? window : globalThis);
