// Lit une description d'infrastructure et la ramène aux feuilles que lib/import.js sait transformer en projet :
//   Docker Compose (.yml), manifestes Kubernetes (.yaml), résultat Nmap (-oX ou -oG), Terraform (.tf ou .tfstate).
// Chaque service, charge, hôte ou ressource devient une carte ; chaque dépendance, un lien.
// Aucune valeur de variable d'environnement ni aucun attribut d'état Terraform n'est recopié : seuls les noms et les ports sont lus.
// Aucune dépendance.  versFeuilles(format, texte) → { feuilles, notes } ; detecter(nomFichier, texte) → format ou null.
(function (racine) {
  'use strict';
  const G = (typeof module === 'object' && module.exports) ? require('./diagrammes.js') : racine.AtlasDiagrammes;
  const FORMATS = { compose: 'Docker Compose', kubernetes: 'Kubernetes', nmap: 'Nmap', terraform: 'Terraform' };
  const MAX = 3 * 1024 * 1024, MAX_CARTES = 400;
  const propre = s => String(s == null ? '' : s).replace(/[\/,<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  const liste = v => Array.isArray(v) ? v : v == null ? [] : [v];
  const objet = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const echapRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pluriel = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');

  // ---------------- YAML : le sous-ensemble utile (blocs, listes, scalaires, [a, b], {a: b}, plusieurs documents) ----------------
  function sansCommentaire(l) {
    let q = null;
    for (let i = 0; i < l.length; i++) { const c = l[i];
      if (q) { if (c === q && l[i - 1] !== '\\') q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '#' && (i === 0 || /\s/.test(l[i - 1]))) return l.slice(0, i); }
    return l;
  }
  function decouper(t, sep) { // coupe hors guillemets et hors crochets
    const parts = []; let q = null, n = 0, cur = '';
    for (const c of t) {
      if (q) { if (c === q) q = null; cur += c; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if (c === '[' || c === '{') n++; if (c === ']' || c === '}') n--;
      if (c === sep && n === 0) { parts.push(cur); cur = ''; } else cur += c;
    }
    parts.push(cur); return parts;
  }
  function scalaire(t, prof) {
    t = String(t).trim(); prof = prof || 0;
    if (t === '' || t === '~' || t === 'null') return null;
    if ((t[0] === '"' && t.endsWith('"') && t.length > 1) || (t[0] === "'" && t.endsWith("'") && t.length > 1)) return t.slice(1, -1);
    if (prof < 6 && t[0] === '[' && t.endsWith(']')) { const d = t.slice(1, -1).trim(); return d ? decouper(d, ',').map(x => scalaire(x, prof + 1)) : []; }
    if (prof < 6 && t[0] === '{' && t.endsWith('}')) { const o = {}; const d = t.slice(1, -1).trim(); if (d) decouper(d, ',').forEach(x => { const m = /^\s*("[^"]*"|'[^']*'|[^:]+?)\s*:\s*(.*)$/.exec(x); if (m) poser(o, scalaire(m[1]), scalaire(m[2], prof + 1)); }); return o; }
    return t;
  }
  const poser = (o, k, v) => { k = String(k); if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = v; };
  const RE_CLE = /^("[^"]*"|'[^']*'|[^\s:][^:]*?)\s*:(?:\s+(.*))?$/;
  function lireYaml(texte) {
    const docs = []; let L = [];
    const finir = () => { if (L.length) { const p = { i: 0 }; docs.push(bloc(L, p, 0)); } L = []; };
    const brutes = String(texte || '').replace(/\r/g, '').split('\n');
    if (brutes.length > 60000) throw new Error('Fichier YAML trop long.');
    for (const b of brutes) {
      if (/^---(\s|$)/.test(b)) { finir(); continue; }
      if (/^\.\.\.\s*$/.test(b)) continue;
      const s = sansCommentaire(b); if (!s.trim()) continue;
      L.push({ n: /^[ \t]*/.exec(s)[0].replace(/\t/g, '  ').length, t: s.trim() });
    }
    finir(); return docs;
  }
  function bloc(L, p, prof) {
    if (prof > 40) throw new Error('YAML trop imbriqué.');
    const n = L[p.i].n;
    const texteBloc = () => { const morceaux = []; while (p.i < L.length && L[p.i].n > n) morceaux.push(L[p.i++].t); return morceaux.join('\n'); };
    const valeur = v => {
      if (v == null || v === '') { // la valeur est dessous : un bloc plus à droite, ou une liste au même retrait
        if (p.i < L.length && (L[p.i].n > n || (L[p.i].n === n && /^-(\s|$)/.test(L[p.i].t) && !/^-(\s|$)/.test(L[p.i - 1].t)))) return bloc(L, p, prof + 1);
        return null;
      }
      if (/^[|>][+-]?\d*$/.test(v)) return texteBloc();
      if (/^[&!]\S+$/.test(v)) return p.i < L.length && L[p.i].n > n ? bloc(L, p, prof + 1) : null; // ancre ou étiquette seule
      return scalaire(v.replace(/^[&!]\S+\s+/, ''));
    };
    if (/^-(\s|$)/.test(L[p.i].t)) {
      const sortie = [];
      while (p.i < L.length && L[p.i].n === n && /^-(\s|$)/.test(L[p.i].t)) {
        const reste = L[p.i].t.slice(1), dec = n + 1 + /^\s*/.exec(reste)[0].length, item = reste.trim();
        if (!item) { p.i++; sortie.push(p.i < L.length && L[p.i].n > n ? bloc(L, p, prof + 1) : null); }
        else if (RE_CLE.test(item) && !/^["'[{]/.test(item) || /^("[^"]*"|'[^']*')\s*:/.test(item)) { L[p.i] = { n: dec, t: item }; sortie.push(bloc(L, p, prof + 1)); } // une table dans la liste
        else { p.i++; sortie.push(scalaire(item)); }
      }
      return sortie;
    }
    const o = {};
    while (p.i < L.length && L[p.i].n === n && !/^-(\s|$)/.test(L[p.i].t)) {
      const m = RE_CLE.exec(L[p.i].t);
      if (!m) { p.i++; continue; } // ligne incomprise : ignorée
      p.i++; poser(o, scalaire(m[1]), valeur(m[2] == null ? '' : m[2].trim()));
    }
    while (p.i < L.length && L[p.i].n > n) p.i++; // un reste mal aligné ne bloque pas la lecture
    return o;
  }

  // ---------------- Docker Compose ----------------
  const portConteneur = v => { // "8080:80", "127.0.0.1:8080:80/tcp", 80, { target, published }
    if (v && typeof v === 'object') return { dedans: String(v.target || ''), dehors: v.published != null ? String(v.published) : '' };
    const t = String(v == null ? '' : v).replace(/\/(tcp|udp)$/i, '').split(':'), dedans = t[t.length - 1], dehors = t.length > 1 ? t[t.length - 2] : '';
    return { dedans: /^\d{1,5}(-\d{1,5})?$/.test(dedans) ? dedans : '', dehors: /^\d{1,5}(-\d{1,5})?$/.test(dehors) ? dehors : '' };
  };
  const PORTS_IMAGES = [[/postgres|postgis|timescale/, '5432'], [/mysql|mariadb|percona/, '3306'], [/redis|valkey|keydb/, '6379'], [/mongo/, '27017'], [/rabbitmq/, '5672'], [/kafka|redpanda/, '9092'], [/elasticsearch|opensearch/, '9200'], [/memcached/, '11211'], [/nats/, '4222'], [/minio/, '9000'], [/mssql|sqlserver/, '1433'], [/nginx|httpd|caddy|apache|traefik/, '80']];
  const portImage = image => { const i = String(image || '').toLowerCase().split('/').pop().split(':')[0]; return (PORTS_IMAGES.find(([re]) => re.test(i)) || [])[1] || ''; };
  function composeVersFeuilles(texte) {
    const doc = lireYaml(texte).find(d => d && typeof d === 'object' && objet(d.services) && Object.keys(objet(d.services)).length);
    if (!doc) throw new Error('Aucun service : le fichier Compose doit contenir une table « services ».');
    const S = objet(doc.services), noms = Object.keys(S).slice(0, MAX_CARTES), formes = new Map(), traits = [], notes = [], vus = new Map();
    const lier = (s, t, port, texte) => { const k = s + '>' + t, d = vus.get(k); if (d) { if (!d.port && port) d.port = port; return; } const tr = { s, t, port: port || '', brut: '', texte }; vus.set(k, tr); traits.push(tr); };
    const ecoute = {};
    noms.forEach(n => { const s = objet(S[n]), reseaux = Array.isArray(s.networks) ? s.networks : Object.keys(objet(s.networks));
      const ports = liste(s.ports).map(portConteneur), dedans = [...new Set(ports.map(p => p.dedans).concat(liste(s.expose).map(String)).filter(Boolean))];
      ecoute[n] = dedans.length ? dedans : [portImage(s.image)].filter(Boolean); // sans port déclaré : le port habituel de l'image
      formes.set(n, { nom: propre(s.container_name || n), sous: propre(s.image || (s.build ? 'construit sur place' : '')), groupe: propre(reseaux[0] ? 'Réseau ' + reseaux[0] : 'Services'), role: [s.image ? 'Image : ' + propre(s.image) : '', dedans.length ? 'Écoute : ' + dedans.join(', ') : ''].filter(Boolean).join(' · ') });
    });
    let publies = 0;
    noms.forEach(n => { const s = objet(S[n]);
      const deps = [...(Array.isArray(s.depends_on) ? s.depends_on : Object.keys(objet(s.depends_on))), ...liste(s.links).map(l => String(l).split(':')[0])];
      deps.map(String).filter(d => formes.has(d) && d !== n).forEach(d => lier(n, d, ecoute[d][0] || '', 'dépend de'));
      // Une variable d'environnement qui nomme un autre service (hôte d'une adresse) révèle un appel. Sa valeur n'est pas recopiée.
      const env = Array.isArray(s.environment) ? s.environment.map(String) : Object.values(objet(s.environment)).map(v => String(v == null ? '' : v));
      env.forEach(v => noms.forEach(d => { if (d === n || d.length < 2) return; const m = new RegExp('(?:^|[=@/\\s,;])' + echapRe(d) + '(?::(\\d{1,5}))?(?=$|[/\\s,;?"\'])').exec(v.includes('=') ? v.slice(v.indexOf('=')) : '=' + v); if (m) lier(n, d, m[1] || ecoute[d][0] || '', 'appelle'); }));
      const dehors = [...new Set(liste(s.ports).map(portConteneur).map(p => p.dehors).filter(Boolean))];
      if (dehors.length) { publies += dehors.length; if (!formes.has('\u0000ext')) formes.set('\u0000ext', { nom: 'Extérieur', sous: 'ports publiés', groupe: 'Extérieur', role: 'Tout ce qui joint les ports publiés par l’hôte.' }); lier('\u0000ext', n, dehors.join(', '), 'port publié'); }
    });
    if (Object.keys(S).length > MAX_CARTES) notes.push('Seuls les ' + MAX_CARTES + ' premiers services sont lus.');
    notes.push(pluriel(noms.length, 'service') + ' lu' + (noms.length > 1 ? 's' : '') + (publies ? ', ' + pluriel(publies, 'port') + ' publié' + (publies > 1 ? 's' : '') : '') + '. Les liens viennent de « depends_on », de « links » et des noms de service cités dans les variables d’environnement ; leurs valeurs ne sont pas reprises.');
    return G.versFeuilles(formes, traits, notes, false, 'service(s)');
  }

  // ---------------- Kubernetes ----------------
  const CHARGES = { Deployment: 'Deployment', StatefulSet: 'StatefulSet', DaemonSet: 'DaemonSet', Pod: 'Pod', Job: 'Job', CronJob: 'CronJob', ReplicaSet: 'ReplicaSet' };
  function kubernetesVersFeuilles(texte) {
    const objets = []; const voir = d => { if (!d || typeof d !== 'object') return; if (Array.isArray(d.items)) d.items.forEach(voir); else if (d.kind && d.metadata) objets.push(d); };
    lireYaml(texte).forEach(voir);
    if (!objets.length) throw new Error('Aucun objet Kubernetes : chaque document doit avoir « kind » et « metadata ».');
    const formes = new Map(), traits = [], notes = [], vus = new Map(), ns = o => String(objet(o.metadata).namespace || 'default');
    const lier = (s, t, port, texte) => { if (s === t) return; const k = s + '>' + t, d = vus.get(k); if (d) { if (!d.port && port) d.port = port; return; } const tr = { s, t, port: port || '', brut: '', texte }; vus.set(k, tr); traits.push(tr); };
    const gabarit = o => o.kind === 'Pod' ? o : o.kind === 'CronJob' ? objet(objet(objet(objet(o.spec).jobTemplate).spec).template) : objet(objet(o.spec).template);
    const charges = objets.filter(o => CHARGES[o.kind]).slice(0, MAX_CARTES).map(o => { const g = gabarit(o), conteneurs = liste(objet(g.spec).containers).map(objet), id = 'c:' + ns(o) + '/' + o.kind + '/' + o.metadata.name;
      const ports = [...new Set(conteneurs.flatMap(c => liste(c.ports).map(p => String(objet(p).containerPort || ''))).filter(Boolean))];
      formes.set(id, { nom: propre(o.metadata.name), sous: propre(o.kind + (conteneurs[0] && conteneurs[0].image ? ' · ' + String(conteneurs[0].image).split('/').pop() : '')), groupe: propre('Espace ' + ns(o)), role: [o.kind, conteneurs.map(c => c.image).filter(Boolean).map(propre).join(', '), ports.length ? 'Écoute : ' + ports.join(', ') : ''].filter(Boolean).join(' · ') });
      return { id, o, ns: ns(o), labels: objet(objet(g.metadata).labels), env: conteneurs.flatMap(c => liste(c.env).map(e => String(objet(e).value == null ? '' : objet(e).value)).concat(liste(c.args).map(String), liste(c.command).map(String))) }; });
    // Un Service désigne des charges par ses étiquettes. Sans charge trouvée, il devient une carte.
    const services = objets.filter(o => o.kind === 'Service').map(o => { const sel = objet(objet(o.spec).selector), cles = Object.keys(sel), n = ns(o);
      let cibles = cles.length ? charges.filter(c => c.ns === n && cles.every(k => String(c.labels[k]) === String(sel[k]))).map(c => c.id) : [];
      const ports = liste(objet(o.spec).ports).map(objet), port = ports.map(p => String(p.port || '')).filter(Boolean).join(', ');
      if (!cibles.length) { const id = 's:' + n + '/' + o.metadata.name; formes.set(id, { nom: propre(o.metadata.name), sous: propre('Service' + (objet(o.spec).externalName ? ' · ' + objet(o.spec).externalName : '')), groupe: propre('Espace ' + n), role: 'Service sans charge trouvée dans ces fichiers.' }); cibles = [id]; }
      return { nom: String(o.metadata.name), ns: n, cibles, port, type: String(objet(o.spec).type || 'ClusterIP') }; });
    const exterieur = () => { if (!formes.has('ext')) formes.set('ext', { nom: 'Extérieur', sous: 'hors de la grappe', groupe: 'Extérieur', role: 'Tout ce qui entre dans la grappe.' }); return 'ext'; };
    services.filter(s => s.type === 'LoadBalancer' || s.type === 'NodePort').forEach(s => s.cibles.forEach(c => lier(exterieur(), c, s.port, s.type)));
    objets.filter(o => o.kind === 'Ingress').forEach(o => { const n = ns(o), id = 'i:' + n + '/' + o.metadata.name, regles = liste(objet(o.spec).rules).map(objet), hotes = regles.map(r => r.host).filter(Boolean);
      formes.set(id, { nom: propre(o.metadata.name), sous: propre('Ingress' + (hotes[0] ? ' · ' + hotes[0] : '')), groupe: propre('Espace ' + n), role: 'Ingress' + (hotes.length ? ' : ' + hotes.map(propre).join(', ') : '') });
      lier(exterieur(), id, liste(objet(o.spec).tls).length ? '443' : '80, 443', 'entrée');
      const fonds = regles.flatMap(r => liste(objet(r.http).paths).map(p => objet(objet(p).backend))).concat([objet(objet(o.spec).defaultBackend), objet(objet(o.spec).backend)]);
      fonds.forEach(b => { const nomS = objet(b.service).name || b.serviceName; if (!nomS) return; const s = services.find(x => x.ns === n && x.nom === String(nomS)), port = String(objet(objet(b.service).port).number || objet(objet(b.service).port).name || b.servicePort || '');
        if (s) s.cibles.forEach(c => lier(id, c, /^\d+$/.test(port) ? port : s.port, 'route')); }); });
    // Une charge qui cite le nom d'un Service (variable, argument) l'appelle. La valeur n'est pas recopiée.
    charges.forEach(c => c.env.forEach(v => services.forEach(s => { if (s.nom.length < 2 || (s.ns !== c.ns && !v.includes(s.nom + '.' + s.ns))) return;
      const m = new RegExp('(?:^|[=@/\\s,;])' + echapRe(s.nom) + '(?:\\.[a-z0-9.-]+)?(?::(\\d{1,5}))?(?=$|[/\\s,;?"\'])').exec('=' + v); if (m) s.cibles.forEach(t => lier(c.id, t, m[1] || s.port, 'appelle')); })));
    const autres = objets.length - charges.length - services.length - objets.filter(o => o.kind === 'Ingress').length;
    notes.push(pluriel(charges.length, 'charge') + ', ' + pluriel(services.length, 'Service') + (autres > 0 ? ', ' + pluriel(autres, 'autre objet') + ' non repris' : '') + '. Les liens viennent des Ingress, des Services exposés et des noms de Service cités dans les variables ; leurs valeurs ne sont pas reprises.');
    return G.versFeuilles(formes, traits, notes, false, 'objet(s)');
  }

  // ---------------- Nmap ----------------
  const attr = (balise, nom) => { const m = new RegExp('\\b' + nom + '\\s*=\\s*"([^"]*)"').exec(balise); return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (x, d) => String.fromCodePoint(+d)) : ''; };
  const reseauDe = ip => { const m = /^(\d+\.\d+\.\d+)\.\d+$/.exec(ip); return m ? 'Réseau ' + m[1] + '.x' : ip.includes(':') ? 'Réseau IPv6' : 'Hôtes'; };
  function nmapVersFeuilles(texte) {
    texte = String(texte || ''); const hotes = [];
    if (/<nmaprun[\s>]/.test(texte)) {
      (texte.match(/<host[\s>][\s\S]*?<\/host>/g) || []).forEach(h => {
        if (/<status[^>]*state="down"/.test(h)) return;
        const adresses = (h.match(/<address\b[^>]*>/g) || []), ip = attr(adresses.find(a => /addrtype="ipv[46]"/.test(a)) || adresses[0] || '', 'addr'), nom = attr((h.match(/<hostname\b[^>]*>/) || [''])[0], 'name');
        const ports = (h.match(/<port\b[\s\S]*?<\/port>/g) || []).filter(p => /<state[^>]*state="open"/.test(p)).map(p => ({ port: attr(p, 'portid'), proto: attr(p, 'protocol'), service: attr((p.match(/<service\b[^>]*>/) || [''])[0], 'name'), produit: attr((p.match(/<service\b[^>]*>/) || [''])[0], 'product') }));
        if (ip) hotes.push({ ip, nom, ports });
      });
    } else {
      texte.split('\n').forEach(l => { const m = /^Host:\s+(\S+)\s+\(([^)]*)\)(.*)$/.exec(l); if (!m) return; const p = /Ports:\s+([^\t]*)/.exec(m[3]); if (!p) return;
        const ports = p[1].split(',').map(x => x.trim().split('/')).filter(x => x[1] === 'open').map(x => ({ port: x[0], proto: x[2] || 'tcp', service: x[4] || '', produit: '' }));
        hotes.push({ ip: m[1], nom: m[2], ports }); });
    }
    const ouverts = hotes.filter(h => h.ports.length);
    if (!ouverts.length) throw new Error('Aucun hôte avec un port ouvert : donnez la sortie XML de Nmap (-oX) ou sa sortie « grepable » (-oG).');
    const formes = new Map([['scan', { nom: 'Scanner', sous: 'poste Nmap', groupe: 'Observation', role: 'Le poste d’où le balayage est parti.' }]]), traits = [], notes = [];
    ouverts.slice(0, MAX_CARTES).forEach((h, i) => { const id = 'h' + i, vus = h.ports.slice(0, 40), udp = vus.some(p => p.proto === 'udp') && !vus.some(p => p.proto !== 'udp');
      formes.set(id, { nom: propre(h.nom || h.ip), sous: propre(h.nom ? h.ip : pluriel(h.ports.length, 'port') + ' ouvert' + (h.ports.length > 1 ? 's' : '')), groupe: reseauDe(h.ip), role: 'Ports ouverts vus par Nmap : ' + vus.map(p => p.port + (p.service ? ' (' + propre(p.service) + (p.produit ? ', ' + propre(p.produit) : '') + ')' : '')).join(' ; ') });
      traits.push({ s: 'scan', t: id, port: (udp ? 'UDP ' : '') + [...new Set(vus.map(p => p.port))].join(', '), brut: '', texte: [...new Set(vus.map(p => p.service).filter(Boolean))].map(propre).join(' ') }); });
    if (ouverts.length > MAX_CARTES) notes.push('Seuls les ' + MAX_CARTES + ' premiers hôtes sont repris.');
    notes.push(pluriel(ouverts.length, 'hôte') + ' avec des ports ouverts' + (hotes.length > ouverts.length ? ', ' + pluriel(hotes.length - ouverts.length, 'hôte') + ' sans port ouvert non repris' : '') + '. Nmap montre ce qui écoute, pas qui appelle : chaque hôte est relié à la carte « Scanner ». Remplacez ces liens par les vrais flux.');
    return G.versFeuilles(formes, traits, notes, false, 'hôte(s)');
  }

  // ---------------- Terraform ----------------
  const COUCHES_TF = [['Identité et secrets', /(iam|role|policy|kms|secret|key_vault|service_account|certificate)/], ['Réseau', /(vpc|subnet|network|route|gateway|_lb|lb_|load_balancer|dns|zone|firewall|security_group|nat|eip|cdn|cloudfront|endpoint)/], ['Données', /(db|rds|sql|dynamo|redis|cache|storage|bucket|s3|queue|sqs|sns|topic|kafka|elasticsearch|opensearch|disk|volume)/], ['Calcul', /(instance|lambda|function|ecs|eks|aks|gke|cluster|container|app_service|vm|virtual_machine|compute|autoscaling|batch|node)/]];
  const coucheTf = type => (COUCHES_TF.find(([, re]) => re.test(type)) || ['Autres ressources'])[0];
  function terraformVersFeuilles(texte) {
    texte = String(texte || ''); const formes = new Map(), traits = [], notes = [], vus = new Set();
    const lier = (s, t) => { if (s === t || !formes.has(s) || !formes.has(t) || vus.has(s + '>' + t)) return; vus.add(s + '>' + t); traits.push({ s, t, port: '', brut: '', texte: 'dépend de' }); };
    const carte = (id, type, nom, etiquette) => formes.set(id, { nom: propre(etiquette || nom), sous: propre(type), groupe: type === 'module' ? 'Modules' : coucheTf(type), role: 'Ressource Terraform ' + propre(id) });
    let etat = null; if (/^\s*\{/.test(texte)) { try { etat = JSON.parse(texte); } catch (x) { throw new Error('État Terraform illisible : ce n’est pas du JSON valide.'); } }
    if (etat) {
      // État (terraform.tfstate) : seuls le type, le nom, l'étiquette « Name » et les dépendances sont lus. Aucun autre attribut.
      const R = liste(etat.resources).map(objet).filter(r => r.mode !== 'data' && r.type && r.name); if (!R.length) throw new Error('Aucune ressource dans cet état Terraform.');
      const idDe = r => (r.module ? r.module + '.' : '') + r.type + '.' + r.name;
      R.slice(0, MAX_CARTES).forEach(r => { const a = objet(objet(liste(r.instances)[0]).attributes); carte(idDe(r), String(r.type), String(r.name), typeof objet(a.tags).Name === 'string' ? objet(a.tags).Name : ''); });
      R.slice(0, MAX_CARTES).forEach(r => liste(r.instances).forEach(i => liste(objet(i).dependencies).forEach(d => lier(idDe(r), String(d)))));
      if (R.length > MAX_CARTES) notes.push('Seules les ' + MAX_CARTES + ' premières ressources sont reprises.');
      notes.push(pluriel(Math.min(R.length, MAX_CARTES), 'ressource') + ' lue' + (R.length > 1 ? 's' : '') + ' dans l’état. Seuls les types, les noms et les dépendances sont repris : aucun attribut, aucun secret.');
    } else {
      // Fichiers .tf : chaque bloc « resource » ou « module » devient une carte ; une référence à une autre ressource devient un lien.
      const sans = texte.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*(#|\/\/).*$/gm, ''), blocs = [], re = /(^|\n)\s*(resource\s+"([^"]+)"\s+"([^"]+)"|module\s+"([^"]+)")\s*\{/g; let m;
      while ((m = re.exec(sans)) && blocs.length < MAX_CARTES) { let i = re.lastIndex, n = 1, q = false; for (; i < sans.length && n > 0; i++) { const c = sans[i]; if (c === '"' && sans[i - 1] !== '\\') q = !q; else if (!q && c === '{') n++; else if (!q && c === '}') n--; }
        blocs.push(m[5] ? { id: 'module.' + m[5], type: 'module', nom: m[5], corps: sans.slice(re.lastIndex, i) } : { id: m[3] + '.' + m[4], type: m[3], nom: m[4], corps: sans.slice(re.lastIndex, i) }); }
      if (!blocs.length) throw new Error('Aucun bloc « resource » ni « module » dans ce fichier Terraform.');
      blocs.forEach(b => { const e = /\bName\s*=\s*"([^"$]+)"/.exec(b.corps); carte(b.id, b.type, b.nom, e ? e[1] : ''); });
      blocs.forEach(b => { const refs = b.corps.replace(/"(?:[^"\\$]|\\.|\$(?!\{))*"/g, s => (s.match(/\$\{[^}]*\}/g) || []).join(' ')).match(/\b(?:module\.[A-Za-z0-9_-]+|[a-z][a-z0-9]*_[a-z0-9_]+\.[A-Za-z0-9_-]+)\b/g) || []; refs.forEach(r => lier(b.id, r)); });
      notes.push(pluriel(blocs.length, 'bloc') + ' lu' + (blocs.length > 1 ? 's' : '') + ' (resource, module). Un lien est tracé quand un bloc en cite un autre. Les ports ne sont pas déduits : complétez-les.');
    }
    // Deux ressources de même nom (une instance « web » et son groupe de sécurité « web ») : le type les distingue.
    const compte = {}; for (const f of formes.values()) compte[f.nom.toLowerCase()] = (compte[f.nom.toLowerCase()] || 0) + 1;
    for (const f of formes.values()) if (compte[f.nom.toLowerCase()] > 1) f.nom = propre(f.nom + ' · ' + f.sous.replace(/^[a-z0-9]+_/, '').replace(/_/g, ' '));
    return G.versFeuilles(formes, traits, notes, false, 'ressource(s)');
  }

  // Reconnaît le format d'après le nom du fichier et son début. Rend null si ce n'est pas une description d'infrastructure.
  function detecter(nom, texte) {
    nom = String(nom || '').toLowerCase(); const t = String(texte || '').slice(0, 200000);
    if (/\.(tf|tfstate|hcl)$/.test(nom) || /\.tfstate\.backup$/.test(nom)) return 'terraform';
    if (/<nmaprun[\s>]/.test(t) || /\.(gnmap|nmap)$/.test(nom) || /^# Nmap .* scan initiated/m.test(t)) return 'nmap';
    if (/\.json$/.test(nom)) return /"terraform_version"\s*:/.test(t) && /"resources"\s*:/.test(t) ? 'terraform' : null;
    if (/\.ya?ml$/.test(nom) || !nom) {
      if (/^\s*services\s*:/m.test(t) && !/^\s*kind\s*:/m.test(t)) return 'compose';
      if (/^\s*kind\s*:/m.test(t) && /^\s*apiVersion\s*:/m.test(t)) return 'kubernetes';
      if (/^\s*services\s*:/m.test(t)) return 'compose';
    }
    return null;
  }
  const LECTEURS = { compose: composeVersFeuilles, kubernetes: kubernetesVersFeuilles, nmap: nmapVersFeuilles, terraform: terraformVersFeuilles };
  function versFeuilles(format, texte) {
    if (!LECTEURS[format]) throw new Error('Format inconnu. Formats lus : ' + Object.keys(FORMATS).join(', ') + '.');
    if (typeof texte !== 'string' || !texte.trim()) throw new Error('Le texte à lire est vide.');
    if (texte.length > MAX) throw new Error('Fichier trop volumineux (3 Mo au plus).');
    return LECTEURS[format](texte);
  }

  const API = { FORMATS, detecter, versFeuilles, lireYaml };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasInfra = API;
})(typeof window !== 'undefined' ? window : globalThis);
