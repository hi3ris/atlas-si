// Liaison entre l'interface et le serveur d'Atlas (comptes, projets partagés, liens publics).
// Sans serveur (fichier ouvert directement, hébergement statique), le moteur démarre comme avant, en local.
// Avec serveur : connexion, liste des projets, puis les diagrammes du projet sont remis au moteur (window.PROJETS).
(function () {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ROLES = { proprietaire: 'Propriétaire', editeur: 'Éditeur', lecteur: 'Lecteur' };
  const $ = id => document.getElementById(id);

  // Crée un élément. Le texte passe toujours par textContent : aucune donnée n'est interprétée comme du HTML.
  function h(balise, attrs, ...enfants) {
    const e = document.createElement(balise);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k in e && k !== 'list' && k !== 'form') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of enfants.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }

  async function api(methode, chemin, corps) {
    const r = await fetch(chemin, { method: methode, credentials: 'same-origin', headers: corps !== undefined ? { 'content-type': 'application/json' } : {}, body: corps !== undefined ? JSON.stringify(corps) : undefined });
    const t = await r.text();
    let j = null;
    try { j = t ? JSON.parse(t) : null; } catch (x) {}
    if (!r.ok) { const e = new Error((j && j.erreur) || ('Erreur ' + r.status)); e.statut = r.status; e.details = j && j.details; throw e; }
    return j;
  }
  const dateFr = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  const titreSur = (titre, nom) => String(titre || nom || '').replace(/&(?!amp;|lt;|gt;|quot;|#39;)/g, '&amp;').replace(/<(?!\/?b>)/g, '&lt;');
  // L'éditeur, s'il est chargé, lance le moteur lui-même (il y applique les brouillons en cours).
  const sansPrive = (k, v) => (k.startsWith('_') || typeof v === 'function' ? undefined : v);
  const DEMO = (() => { try { const p = (window.PROJETS || []).find(x => x.slug === 'demo'); return p ? JSON.stringify(p, sansPrive) : null; } catch (x) { return null; } })();
  const demarrerMoteur = () => (window.AtlasEditeur ? window.AtlasEditeur.lancer() : window.demarrerAtlas());
  const versProjet = (d, role) => Object.assign({}, d.contenu, { slug: d.id, nom: d.nom, titre: titreSur(d.contenu && d.contenu.titre, d.nom), _serveur: { id: d.id, version: d.version, role } });

  const STYLE = `
  .abarre{position:sticky;top:0;z-index:30;display:flex;flex-wrap:wrap;align-items:center;gap:10px;min-height:56px;padding:8px 16px;background:var(--surface);border-bottom:1px solid var(--line);font:13px var(--f-ui);color:var(--muted)}
  .abarre .marque{font:700 16px var(--f-title);color:var(--text);margin-right:6px}
  .pnom{color:var(--text);font-weight:600}.abarre .pousse{flex:1}
  .aecran{position:relative;z-index:3;max-width:980px;margin:0 auto;padding:36px 24px 80px;font-family:'IBM Plex Sans',sans-serif;color:var(--text)}
  .aecran h1{font-family:'Plus Jakarta Sans',sans-serif;font-size:26px;margin:0 0 6px}.aecran .sous{color:var(--muted);margin:0 0 24px}
  .acarte{background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:22px}
  .aform{display:grid;gap:12px;max-width:420px}.aform label{display:grid;gap:5px;font-size:13px;color:var(--muted)}
  .aform input,.aform select,.adlg input,.adlg select{font:inherit;padding:9px 11px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--text)}
  .aerr{color:var(--fw);font-size:13px;min-height:1.2em;white-space:pre-wrap}.aok{color:var(--data);font-size:13px}
  .agrille{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px;margin-top:18px}
  .aprojet{text-align:left;font:inherit;color:inherit;cursor:pointer;display:grid;gap:6px}.aprojet:hover{border-color:var(--accent)}
  .aprojet b{font-family:'Plus Jakarta Sans',sans-serif;font-size:16px}.aprojet .m{font:12px var(--f-ui);color:var(--muted)}
  .aactions{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}
  .adlg{border:1px solid var(--line);border-radius:14px;padding:0;background:var(--bg2);color:var(--text);width:min(680px,94vw);max-height:88vh;font-family:'IBM Plex Sans',sans-serif}
  .adlg::backdrop{background:rgba(10,17,30,.45)}.adlg .tete{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--line)}
  .adlg h2{font-family:'Plus Jakarta Sans',sans-serif;font-size:18px;margin:0}.adlg h3{font:600 11px var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:18px 0 8px}
  .adlg .corps{padding:6px 20px 20px;overflow:auto;max-height:calc(88vh - 70px)}
  .aligne{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px}.aligne .g{flex:1;min-width:160px}.aligne .m{color:var(--muted);font-size:12px}
  .aurl{font-family:'JetBrains Mono',monospace;font-size:11.5px;word-break:break-all;background:var(--bg);border:1px dashed var(--accent);border-radius:8px;padding:10px;margin:8px 0}
  .a2f{max-width:560px;margin:0 auto}.a2f ol{margin:0 0 16px;padding-left:20px;display:grid;gap:14px;font-size:14px}.a2f ol li::marker{font-weight:700}
  .a2f .qr{width:196px;height:196px;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#fff;margin:10px 0}.a2f .qr svg{display:block;width:100%;height:100%}
  .a2f .cle{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px}.a2f code{font:600 14px 'JetBrains Mono',monospace;letter-spacing:.06em;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 10px;word-break:break-all}
  .a2f input[name=code]{font:600 20px 'JetBrains Mono',monospace;letter-spacing:.18em;max-width:240px}
  .a2f .codes{list-style:none;padding:14px 16px;margin:14px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px;background:var(--bg);border:1px dashed var(--line2);border-radius:10px;font:600 15px 'JetBrains Mono',monospace}
  .a2f .note{font-size:13px;color:var(--muted);margin:10px 0 0}.a2f .coche{display:flex;align-items:center;gap:8px;font-size:14px;margin:14px 0}
  /* Connexion : deux volets. À gauche le formulaire ; à droite un panneau de marque (accroche, aperçu du produit, atouts). */
  .aecran.planche{max-width:none;margin:0;padding:0;container-type:inline-size;font-family:var(--f-ui);color:var(--text);font-size:14px;line-height:1.45}
  .aecran.planche *{box-sizing:border-box}
  .coord{font:500 11px/1 var(--f-mono);letter-spacing:.04em;color:var(--muted)}
  .globe{display:block;overflow:visible}
  .globe .grat{fill:none;stroke:var(--graticule);stroke-width:1}.globe .grat-strong{fill:none;stroke:var(--graticule-strong);stroke-width:1.2}
  .globe .limb{fill:var(--surface);fill-opacity:.35;stroke:var(--neatline);stroke-width:1.25}
  .globe .route{fill:none;stroke:var(--brand-ocre);stroke-width:2.5;stroke-linecap:round}.globe .route.encre{stroke:var(--neatline);stroke-width:2}
  .globe .node{fill:var(--neatline)}.globe .node-hole{fill:var(--bg)}
  .auth{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);min-height:100vh;background:var(--surface)}
  .auth-form{display:flex;flex-direction:column;padding:28px 40px;min-width:0}
  .auth-marque{display:flex;align-items:center;gap:10px;font:700 18px var(--f-title);letter-spacing:-.01em}
  .auth-form .inner{width:100%;max-width:380px;margin:auto;display:flex;flex-direction:column;gap:20px;padding:40px 0}.auth-form .inner.large{max-width:470px}
  .auth-form h1{font:700 28px/1.2 var(--f-title);letter-spacing:-.02em;margin:0;text-wrap:balance}
  .auth-form .sous{font-size:14px;color:var(--muted);margin:8px 0 0}.auth-titre{display:block}
  .auth-form .tag{align-self:flex-start}.tag.acc{background:var(--accent-soft);color:var(--accent)}
  .auth-libre{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:14px 0 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font-size:13px;color:var(--text)}.auth-libre .linkbtn{display:inline-flex;align-items:center;gap:5px;font-weight:600}
  .auth-pied{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--muted)}
  .auth-aside{position:relative;overflow:hidden;margin:12px;border-radius:20px;background:var(--brand-panel);color:var(--on-brand);display:flex;flex-direction:column;justify-content:space-between;gap:24px;padding:44px}
  .auth-aside .globe .grat{stroke:rgba(238,242,248,.10)}.auth-aside .globe .grat-strong,.auth-aside .globe .limb{stroke:rgba(238,242,248,.22);fill:none}
  .auth-aside .globe .node{fill:#EEF2F8}.auth-aside .globe .node-hole{fill:var(--brand-panel)}.auth-aside .globe .route.encre{stroke:rgba(238,242,248,.5)}
  .auth-aside h2{font:700 30px/1.15 var(--f-title);letter-spacing:-.02em;color:var(--on-brand);margin:0}
  .auth-aside .coord{color:var(--on-brand-muted)}.auth-aside p{margin:0;color:var(--on-brand-muted);font-size:15px;max-width:460px}
  .auth-texte{position:relative;display:flex;flex-direction:column;gap:14px;max-width:520px}
  .ax-globe{position:absolute;width:820px;height:820px;right:-300px;top:120px;pointer-events:none}
  .feats{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
  .feat{display:flex;gap:10px;align-items:flex-start;color:var(--on-brand-muted);font-size:14px}.feat .ici{color:var(--brand-ocre);flex:none;margin-top:2px}.feat b{color:var(--on-brand);font-weight:600}
  /* Aperçu du produit, dans le panneau de marque : un schéma en couches, une étape de simulation allumée, une fiche. */
  .mock{position:relative;height:262px;max-width:560px;background:var(--surface);color:var(--text);border-radius:14px;box-shadow:0 24px 60px -20px rgba(0,0,0,.55);overflow:hidden}
  .mock-bar{display:flex;align-items:center;gap:8px;height:38px;padding:0 12px;border-bottom:1px solid var(--line);font-size:12px;color:var(--muted)}
  .mock-bar i{width:8px;height:8px;border-radius:50%;background:var(--line2);display:inline-block}.mock-bar b{margin-left:8px;font-weight:600;color:var(--text)}
  .mock-band{position:absolute;left:12px;right:12px;border-radius:8px;border:1px solid var(--line);background:var(--surface2)}
  .mock-band span{position:absolute;left:10px;top:6px;font:600 9px var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
  .mock-card{position:absolute;width:124px;height:34px;border-radius:7px;background:var(--surface);border:1px solid var(--line2);box-shadow:var(--ombre);display:flex;align-items:center;gap:6px;padding:0 8px;font:600 10px var(--f-ui)}
  .mock-card i{width:16px;height:16px;border-radius:4px;flex:none;display:inline-block}.mock-card.hot{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
  .mock svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .mock-fiche{position:absolute;right:12px;top:54px;width:150px;padding:10px;border-radius:10px;background:var(--surface);border:1px solid var(--line);box-shadow:var(--ombre-lg);font-size:11px;display:flex;flex-direction:column;gap:6px}
  .mock-fiche b{font-size:12px}.mock-fiche span{font:10px var(--f-mono);color:var(--muted)}.mock-fiche em{align-self:flex-start;font-style:normal;font-size:10px;padding:2px 7px;border-radius:999px;background:var(--ok-soft);color:var(--ok)}
  .mock-etape{position:absolute;right:12px;bottom:12px;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;background:var(--text);color:var(--bg);font-size:10px;font-weight:600}
  .mock-etape i{width:6px;height:6px;border-radius:50%;background:var(--brand-ocre)}
  @container (max-width:1100px){.auth{grid-template-columns:minmax(0,1fr) minmax(0,.9fr)}.auth-aside{padding:32px}.feats{grid-template-columns:1fr}.mock-fiche{display:none}}
  @container (max-width:860px){.auth{grid-template-columns:minmax(0,1fr)}.auth-aside{display:none}.auth-form{padding:20px}}
  .cx-form{display:flex;flex-direction:column;gap:16px}.cx-alerte:empty{display:none}
  .fld{display:flex;flex-direction:column;gap:5px}.fld label{font-size:12px;font-weight:600;color:var(--muted)}
  .fld input{height:38px;padding:0 10px;border-radius:8px;border:1px solid var(--line2);background:var(--surface);color:var(--text);font:400 14px var(--f-ui);width:100%}
  .fld input:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  .fld.lg input{height:42px;border-radius:10px;padding:0 12px}.fld.lg input:focus-visible{outline:none;border-color:var(--primary);box-shadow:0 0 0 4px var(--primary-soft)}.fld input:disabled{background:var(--surface2);color:var(--muted)}
  .fld .help{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}
  .alert{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:10px;font-size:13px;line-height:1.4;border:1px solid;white-space:pre-wrap}
  .alert.dng{background:var(--danger-soft);border-color:var(--danger);color:var(--text)}.alert.dng .ici{color:var(--danger)}
  .alert.warn{background:var(--warn-soft);border-color:var(--warn);color:var(--text)}.alert.warn .ici{color:var(--warn)}
  .pw{position:relative}.pw input{padding-right:84px}
  .pw .pw-toggle{position:absolute;right:6px;top:7px;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--primary);font:600 12px var(--f-ui);cursor:pointer}
  .pw .pw-toggle:hover{background:var(--primary-soft)}.pw .pw-toggle:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
  .cx-cta{height:44px;border-radius:10px;justify-content:center;width:100%;font-size:14px;font-weight:600}.cx-cta:disabled{opacity:.75;cursor:default}
  .spin{width:14px;height:14px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:at-spin .8s linear infinite;flex:none}
  @keyframes at-spin{to{transform:rotate(360deg)}}
  @media (prefers-reduced-motion:reduce){.spin{animation:none;border-right-color:currentColor;opacity:.6}}
  .cx-bascule{font-size:13px;color:var(--muted);margin:0}
  .linkbtn{border:0;background:none;padding:2px;color:var(--primary);font:600 13px var(--f-ui);text-decoration:underline;text-underline-offset:3px;cursor:pointer;border-radius:4px}
  .linkbtn:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  .auth-form .a2f{max-width:none;margin:0;display:flex;flex-direction:column;gap:16px}.auth-form .a2f ol{margin:0}
  /* Mes projets : barre latérale (filtres, démarrer, compte) et contenu. */
  .aecran.table{max-width:none;margin:0;padding:0;container-type:inline-size;background:var(--bg);min-height:100vh;font-family:var(--f-ui);color:var(--text)}
  .aecran.table *{box-sizing:border-box}
  .app{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:100vh}
  .side{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:4px;padding:16px 12px;background:var(--surface);border-right:1px solid var(--line);overflow:auto}
  .side-brand{display:flex;align-items:center;gap:10px;padding:4px 8px 16px;color:var(--text);text-decoration:none;font:700 18px var(--f-title);letter-spacing:-.01em}
  .side-sec{font:600 11px var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:16px 10px 6px;margin:0}
  .side-link{display:flex;align-items:center;gap:10px;min-height:36px;padding:0 10px;border-radius:8px;border:0;background:transparent;color:var(--text);font:500 13px var(--f-ui);text-decoration:none;cursor:pointer;text-align:left;width:100%}
  .side-link:hover{background:var(--surface2)}.side-link[aria-pressed="true"]{background:var(--primary-soft);color:var(--primary);font-weight:600}
  .side-link .n{margin-left:auto;font:500 11px var(--f-mono);color:var(--muted)}.side-link:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
  .side-user{margin-top:auto;position:relative;display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line);border-radius:12px}
  .side-user .qui{min-width:0;flex:1;display:grid}.side-user .qui b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.side-user .qui small{font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .avatar{width:32px;height:32px;border-radius:50%;background:var(--primary-soft);color:var(--primary);font:700 12px var(--f-ui);display:inline-flex;align-items:center;justify-content:center;flex:none}
  .side-user .menu .menulist,.topbar .menu .menulist{left:auto;right:0;bottom:calc(100% + 6px);top:auto;min-width:240px}.topbar .menu .menulist{bottom:auto;top:calc(100% + 6px)}
  .menulist .bascule{justify-content:space-between}.menulist .bascule small{font:12px var(--f-mono);color:var(--muted)}
  .topbar{display:none}
  .content{min-width:0;padding:32px 40px 64px;display:flex;flex-direction:column;gap:20px;max-width:1320px;width:100%}
  .pj-head{display:flex;flex-wrap:wrap;align-items:flex-end;gap:16px 24px}.pj-head>div:first-child{flex:1 1 260px;display:grid;gap:4px}
  .pj-head h1{font:700 28px/1.15 var(--f-title);letter-spacing:-.02em;margin:0}.pj-head p{margin:0;color:var(--muted);font-size:14px}
  .pj-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.pj-actions .abtn.fantome,.plcard .abtn.fantome,.abarre .abtn.fantome{border-color:transparent;background:transparent}
  .pj-aide{font-size:12px;color:var(--muted);flex-basis:100%;text-align:right;margin:0}
  .pj-tools{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
  .pj-search{position:relative;flex:1 1 280px}.pj-search .ici{position:absolute;left:11px;top:11px;color:var(--muted);pointer-events:none}
  .pj-search input{width:100%;height:38px;padding:0 70px 0 36px;border-radius:10px;border:1px solid var(--line2);background:var(--surface);color:var(--text);font:400 14px var(--f-ui)}
  .pj-search kbd{position:absolute;right:10px;top:9px;font:500 11px var(--f-mono);color:var(--muted);border:1px solid var(--line);border-radius:5px;padding:2px 6px;pointer-events:none}
  .pj-search input:focus-visible,.pj-tools select:focus-visible{outline:2px solid var(--primary);outline-offset:2px}.pj-search .ibtn{position:absolute;right:3px;top:3px;background:var(--surface)}
  .pj-tools select{height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--line2);background:var(--surface);color:var(--text);font:400 13px var(--f-ui)}
  .pj-tools .seg.pj-filtres{display:none}
  .seg{display:inline-flex;padding:3px;border-radius:10px;background:var(--surface2);border:1px solid var(--line);gap:2px}
  .seg button{height:30px;padding:0 12px;border:0;border-radius:7px;background:transparent;color:var(--muted);font:500 13px/1 var(--f-ui);cursor:pointer;display:inline-flex;align-items:center;gap:6px}
  .seg button[aria-checked="true"]{background:var(--surface);color:var(--text);box-shadow:var(--ombre);font-weight:600}.seg button:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
  .dotgrid{background-image:radial-gradient(var(--dot) 1px,transparent 1.2px);background-size:20px 20px}
  .plgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(272px,1fr));gap:16px}
  .plcard{position:relative;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow-card);transition:border-color .15s,transform .15s}
  .plcard:hover{border-color:var(--line2);transform:translateY(-1px)}.plcard:focus-within{outline:2px solid var(--primary);outline-offset:2px}.plcard[hidden]{display:none}
  @media (prefers-reduced-motion:reduce){.plcard{transition:none}.plcard:hover{transform:none}}
  .plcard .vignette{position:relative;height:116px;background-color:var(--surface2);border-bottom:1px solid var(--line);overflow:hidden;border-radius:16px 16px 0 0}
  .plcard .vignette .globe{position:absolute;right:-26px;top:-30px}.plcard .vignette .coord{position:absolute;left:14px;bottom:12px}
  .plcard .vignette .pl{position:absolute;left:14px;top:12px;width:34px;height:34px;border-radius:10px;background:var(--surface);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font:700 13px var(--f-title);color:var(--text);box-shadow:var(--ombre)}
  .badge-dif{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:999px;border:1px solid color-mix(in srgb,var(--danger) 40%,transparent);background:var(--danger-soft);color:var(--danger);font:600 11px var(--f-ui);white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  .badge-dif .ic{width:12px;height:12px}.plcard .vignette .badge-dif{position:absolute;right:12px;bottom:10px;max-width:calc(100% - 130px)}
  .plcard .plbody{padding:14px 16px 4px;display:flex;flex-direction:column;gap:6px;flex:1}
  .plcard .plname{font:700 15px/1.3 var(--f-title);color:var(--text);text-decoration:none}.plcard .plname::after{content:"";position:absolute;inset:0;border-radius:16px}.plcard .plname:focus-visible{outline:none}
  .plcard .pldesc{font-size:13px;line-height:1.45;color:var(--muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0}
  .plcard .plmeta{display:flex;flex-wrap:wrap;gap:6px;padding:8px 16px 0}
  .chipm{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:7px;background:var(--surface2);color:var(--muted);font-size:12px}.chipm .ic{width:13px;height:13px}
  .plcard .plfoot{display:flex;align-items:center;gap:10px;padding:12px 12px 14px 16px;margin-top:8px}
  .avatars{display:flex}.avatars span{width:24px;height:24px;border-radius:50%;margin-left:-6px;border:2px solid var(--surface);background:var(--surface2);color:var(--muted);font:700 9px var(--f-ui);display:inline-flex;align-items:center;justify-content:center}.avatars span:first-child{margin-left:0}
  .plcard .plmenu{position:relative;z-index:1;margin-left:auto}.plcard .fld{position:relative;z-index:1}.plcard .plmenu .menulist{right:0;left:auto;bottom:calc(100% + 4px);top:auto;min-width:210px}
  .plcard.add{border-style:dashed;box-shadow:none;background:transparent;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center;color:var(--muted);min-height:300px}.plcard.add:hover{transform:none}.plcard.add b{color:var(--text);font:600 15px var(--f-title)}
  .pltable{width:100%;border-collapse:separate;border-spacing:0;font-size:13px;background:var(--surface);border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:var(--shadow-card)}
  .pltable th{font:600 11px var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);background:var(--surface2)}
  .pltable td{padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:middle}.pltable tr:last-child td{border-bottom:0}.pltable tbody tr:hover{background:var(--surface2)}.pltable tr[hidden]{display:none}
  .pltable td a{font-weight:600;color:var(--text);text-decoration:none}.pltable td a:hover{text-decoration:underline}.pltable td small{display:block;color:var(--muted);font:11px var(--f-mono);margin-top:2px}
  .pltable .projet{display:flex;align-items:center;gap:12px}.pltable .num{width:30px;height:30px;border-radius:9px;background:var(--surface2);border:1px solid var(--line);display:inline-flex;align-items:center;justify-content:center;font:700 12px var(--f-title);flex:none}
  .pj-vide{display:grid;grid-template-columns:220px minmax(0,1fr);gap:40px;align-items:center;padding:40px;background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow-card)}
  .pj-vide h2,.pj-vide h1{font:700 24px/1.2 var(--f-title);margin:6px 0 8px}.pj-vide p{margin:0 0 18px;color:var(--muted);font-size:14px}
  .pj-tuiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  .pj-tuile{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:16px;border:1px solid var(--line2);border-radius:12px;background:var(--surface);color:var(--text);text-align:left;font:inherit;cursor:pointer}
  .pj-tuile:hover{background:var(--surface2)}.pj-tuile:focus-visible{outline:2px solid var(--primary);outline-offset:2px}.pj-tuile small{color:var(--muted);font-size:12px}
  .pj-tuile.pri{border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-soft)}.pj-tuile .reco{position:absolute;right:10px;top:10px;font:600 10px var(--f-ui);padding:2px 7px;border-radius:999px;background:var(--primary-soft);color:var(--primary)}
  .pj-vide p.pj-lien{margin:14px 0 0;font-size:13px}
  @container (max-width:1100px){.pltable .opt{display:none}}
  @container (max-width:900px){
    .app{grid-template-columns:minmax(0,1fr)}.side{display:none}
    .topbar{display:flex;align-items:center;gap:10px;height:56px;padding:0 12px;background:var(--surface);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}.topbar .pousse{flex:1}
    .content{padding:20px 16px 48px}.pj-tools .seg.pj-filtres{display:inline-flex}.pj-aide{text-align:left}
  }
  @container (max-width:560px){.pj-vide{grid-template-columns:1fr;padding:24px}.pj-vide>span>.globe{display:none}.pj-tuiles{grid-template-columns:1fr}.pltable .opt2{display:none}.pj-search kbd{display:none}}
  .pj-rien{display:grid;justify-items:center;gap:8px;padding:48px 20px;text-align:center;color:var(--muted)}.pj-rien h2{font:700 18px var(--f-title);color:var(--text);margin:0}.pj-rien p{margin:0}
  .abarre .compte{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 10px 0 4px;border-radius:8px;cursor:pointer;list-style:none;color:var(--text);font:500 13px var(--f-ui)}
  .abarre .compte::-webkit-details-marker{display:none}.abarre .compte:hover,.abarre details[open]>.compte{background:var(--surface2)}
  .abarre .compte .rond{width:28px;height:28px;border-radius:50%;background:var(--primary-soft);color:var(--primary);font:700 11px var(--f-ui);display:inline-flex;align-items:center;justify-content:center}
  .abarre .menu .menulist{right:0;left:auto;min-width:250px}.menulist .bascule{justify-content:space-between}.menulist .bascule small{font:12px var(--f-mono);color:var(--muted)}
  @container (max-width:560px){.abarre .compte .nomc,.abarre .txtc{display:none}}
  .dlg-projet{border:1px solid var(--line);border-radius:14px;padding:0;background:var(--surface);color:var(--text);width:min(520px,94vw);font-family:var(--f-ui)}
  .dlg-projet::backdrop{background:rgba(10,17,30,.55)}.dlg-projet .tete{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--line)}.dlg-projet h2{font:700 18px var(--f-title);margin:0}
  .dlg-projet form{display:grid;gap:14px;padding:18px 20px 20px}.dlg-projet .fld textarea{padding:8px 10px;border-radius:8px;border:1px solid var(--line2);background:var(--surface);color:var(--text);font:400 14px/1.45 var(--f-ui);resize:none;width:100%}
  .dlg-projet .fld .help{justify-content:space-between}.dlg-projet .fld label small{font-weight:400}.dlg-projet .signe{display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface2);font-size:13px}
  .dlg-projet .signe small{display:block;color:var(--muted)}.dlg-projet .pied{display:flex;justify-content:flex-end;gap:8px}.dlg-projet .aerr{min-height:0}
  .tdb-chiffres{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px}
  .tdb-chiffre{background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:12px 14px;display:grid;gap:2px}.tdb-chiffre b{font:700 24px var(--f-title);font-variant-numeric:tabular-nums}.tdb-chiffre span{font-size:12px;color:var(--muted)}
  .tdb-table{overflow-x:auto}.tdb-table table{width:100%;border-collapse:collapse;font-size:13px}.tdb-table caption{text-align:left;font:700 15px var(--f-title);padding:0 0 8px}
  .tdb-table th,.tdb-table td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.tdb-table thead th{font:600 11px var(--f-ui);letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
  .tdb-table tbody th{font-weight:500}.tdb-table a{color:var(--accent);font-weight:600}
  #tdbJours{font:inherit;font-size:13px;padding:7px 10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--text)}
  .tdb-table .num{text-align:right;font-variant-numeric:tabular-nums}.tdb-table .m{display:block;color:var(--muted);font-size:12px}
  .agents{display:grid;gap:18px}.agents h2{font:700 17px var(--f-title);margin:0 0 4px}.agents .acarte{display:grid;gap:12px}.agents .m{font-size:13px;color:var(--muted);margin:0}
  .agents pre{margin:0;padding:14px 16px;background:var(--bg);border:1px solid var(--line);border-radius:10px;font:12.5px/1.55 'JetBrains Mono',monospace;white-space:pre-wrap;word-break:break-word;color:var(--text)}
  .asigne{font-size:12px;color:var(--muted)}.asigne a{color:inherit;text-decoration:underline;text-underline-offset:2px}.asigne a:hover{color:var(--text)}.asigne a:focus-visible{outline:2px solid var(--primary);outline-offset:2px;border-radius:3px}
  .apied{margin-top:32px;padding:16px 0 56px;border-top:1px solid var(--line);text-align:center}
  .as-bouton{position:fixed;right:14px;bottom:58px;z-index:60;box-shadow:var(--ombre);background:var(--surface);font-family:var(--f-ui)}
  .as-panneau{position:fixed;right:14px;bottom:14px;z-index:65;width:min(400px,calc(100vw - 28px));height:min(600px,calc(100vh - 28px));display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line2);border-radius:16px;box-shadow:0 18px 50px -12px rgba(21,36,59,.45);font-family:var(--f-ui);color:var(--text);overflow:hidden}
  .as-panneau[hidden]{display:none}.as-tete{display:flex;align-items:center;gap:6px;padding:10px 10px 10px 14px;border-bottom:1px solid var(--line);flex:none}.as-tete b{display:inline-flex;align-items:center;gap:8px;font:700 15px var(--f-title)}.as-panneau .pousse{flex:1}
  .as-fil{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:1.5}.as-fil:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
  .as-msg{max-width:88%;padding:9px 12px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}.as-msg.moi{align-self:flex-end;background:var(--primary-soft);color:var(--text)}.as-msg.lui{align-self:flex-start;background:var(--surface2);border:1px solid var(--line)}
  .as-action,.as-etat{font-size:12.500px;color:var(--muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap}.as-action.ko{color:var(--danger)}.as-vide{color:var(--muted);font-size:13px;margin:auto 0}
  .as-form{display:flex;gap:8px;align-items:flex-end;padding:10px;border-top:1px solid var(--line)}.as-form textarea{flex:1;resize:none;padding:9px 10px;border-radius:10px;border:1px solid var(--line2);background:var(--surface);color:var(--text);font:400 14px/1.4 var(--f-ui)}.as-form textarea:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
  .as-form .ibtn{flex:none;width:38px;height:38px;border:1px solid var(--line2);border-radius:10px;background:var(--surface)}.as-form .ibtn:disabled{opacity:.5}
  .as-pj{display:flex;align-items:center;gap:10px;margin:0 10px;padding:8px 10px;border:1px solid var(--line2);border-radius:10px;font-size:12.5px;color:var(--text)}.as-pj[hidden]{display:none}.as-pj img{width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid var(--line2)}.as-pj span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.as-msg .as-joint{display:block;margin-top:4px;font-size:11.5px;opacity:.85}
  .as-note{margin:0;padding:0 12px 10px;font-size:11.500px;color:var(--muted)}@media (max-width:560px){.as-bouton span{display:none}}@media print{#aassistant{display:none}}
  details.menu.asupport{position:fixed;right:14px;bottom:14px;z-index:60;font-family:var(--f-ui)}.asupport>summary{box-shadow:var(--ombre);background:var(--surface);list-style:none}.asupport>summary::-webkit-details-marker{display:none}
  .asupport .menulist{right:0;left:auto;top:auto;bottom:calc(100% + 6px);min-width:250px}.asupport .menulist a{text-decoration:none}
  @media (max-width:560px){.asupport>summary span{display:none}}@media print{.asupport{display:none}}
  .adlg textarea{width:100%;padding:10px;border-radius:10px;border:1px solid var(--line2);background:var(--surface);color:var(--text);font:400 14px/1.5 var(--f-ui);resize:vertical}
  .oa-droits{border:0;padding:0;margin:0;display:grid;gap:8px}.oa-droits legend{font:600 13px var(--f-ui);padding:0;margin-bottom:6px}
  .oa-choix{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--line2);border-radius:10px;cursor:pointer}.oa-choix:has(input:checked){border-color:var(--primary);background:var(--primary-soft)}.oa-choix:focus-within{outline:2px solid var(--primary);outline-offset:2px}
  .oa-choix span{display:grid;gap:2px}.oa-choix b{font-size:14px}.oa-choix small{font-size:12.5px;color:var(--muted)}.oa-choix input{margin-top:3px}
  .oa-portee{display:grid;gap:6px;font:600 13px var(--f-ui)}.oa-portee select{height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--line2);background:var(--surface);color:var(--text);font:400 14px var(--f-ui)}
  .agents .secret{border:1px dashed var(--accent);background:var(--accent-soft);border-radius:10px;padding:12px 14px;display:grid;gap:8px}.agents .secret code{font:600 13px 'JetBrains Mono',monospace;word-break:break-all}
  .agents .aform{max-width:none;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));align-items:end}.agents .aform .aerr{grid-column:1/-1;min-height:0}.agents ul{margin:0;padding-left:18px;font-size:14px;display:grid;gap:4px}
  .aonglets{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:8px 0 4px}.aonglets button{font:600 13px var(--f-ui);padding:9px 14px;border:0;border-bottom:3px solid transparent;background:none;color:var(--muted);cursor:pointer}
  .aonglets button[aria-selected="true"]{color:var(--text);border-bottom-color:var(--primary)}.aonglets button:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
  .azone{margin-top:22px;padding:14px 16px;border:1px solid var(--danger);border-radius:10px;display:grid;gap:10px}.azone h3{margin:0;color:var(--danger)}.azone input{max-width:320px}
  .apfichier{display:flex;align-items:center;gap:10px;margin:14px 0 4px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.apfichier b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 13px var(--f-mono)}
  .apcompte{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0 0;padding:0;list-style:none}.apcompte li{padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.apcompte b{display:block;font:700 22px/1.1 var(--f-title)}.apcompte span{font-size:12px;color:var(--muted)}.apcompte li.alerte{border-color:var(--warn,#9a6200)}
  .appuces{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}.appuces li{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border:1px solid var(--line);border-radius:999px;font-size:12.5px;background:var(--surface)}.appuces li.non{border-style:dashed;color:var(--muted)}.appuces .ic{width:13px;height:13px}
  .apnotes{margin:0;padding:0;list-style:none;display:grid;gap:6px}.apnotes li{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:var(--surface2);font-size:13px}.apnotes .ic{width:15px;height:15px;flex:none;margin-top:2px}
  .appied{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}#ap-nom{width:100%;box-sizing:border-box}.pj-lien{margin-top:14px;font-size:13px;color:var(--muted)}.pj-lien button{border:0;background:none;padding:0;font:inherit;color:var(--primary);text-decoration:underline;cursor:pointer}.pj-lien button:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  @media (max-width:520px){.apcompte{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .repere{position:fixed;z-index:400;width:min(300px,calc(100vw - 24px));padding:14px 16px;border-radius:12px;background:var(--text);color:var(--bg2);box-shadow:0 14px 40px rgba(10,17,30,.35);font:13px/1.5 var(--f-ui)}
  .repere small{display:block;font:600 11px var(--f-mono);letter-spacing:.06em;text-transform:uppercase;opacity:.75}.repere h2{font:700 15px/1.3 var(--f-title);margin:4px 0;color:inherit}.repere p{margin:0}
  .repere .rang{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}.repere button{font:600 12.5px var(--f-ui);padding:6px 12px;border-radius:8px;border:1px solid currentColor;background:none;color:inherit;cursor:pointer}.repere button.pri{background:var(--bg2);color:var(--text);border-color:var(--bg2)}.repere button:focus-visible{outline:2px solid var(--bg2);outline-offset:2px}
  .repere-anneau{position:fixed;z-index:399;pointer-events:none;border:3px solid var(--primary);border-radius:10px;box-shadow:0 0 0 4px rgba(255,255,255,.7)}
  .acompte{border-bottom:1px solid var(--line)}.acompte>summary{list-style:none;cursor:pointer;border-bottom:0}.acompte>summary::-webkit-details-marker{display:none}.acompte>summary:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  .acompte>summary::after{content:'Gérer';font:600 12.5px var(--f-ui);color:var(--primary);text-decoration:underline}.acompte[open]>summary::after{content:'Fermer'}
  .agerer{display:grid;gap:10px;padding:4px 0 14px}.agerer .rang{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.agerer label{font-size:12.5px;color:var(--muted);display:flex;flex-wrap:wrap;gap:8px;align-items:center}.agerer input{max-width:220px}
  .acodes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:8px 0;padding:0;list-style:none;font:600 14px var(--f-mono)}
  .presence{display:inline-flex;align-items:center}.presence:empty{display:none}.presence .rond{position:relative;display:inline-grid;place-items:center;width:28px;height:28px;margin-left:-6px;border-radius:50%;border:2px solid var(--surface);background:var(--primary-soft);color:var(--text);font:700 11px var(--f-ui)}
  .presence .rond:first-child{margin-left:0}.presence .rond.edite{border-color:var(--accent)}.presence .rond.edite::after{content:'✎';position:absolute;right:-5px;bottom:-6px;width:15px;height:15px;border-radius:50%;background:var(--accent);color:var(--surface);font-size:10px;line-height:15px;text-align:center}
  .avisdirect{position:fixed;left:50%;transform:translateX(-50%);bottom:76px;z-index:300;max-width:min(560px,calc(100vw - 24px));display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid var(--line2);border-left:4px solid var(--accent);background:var(--surface);color:var(--text);box-shadow:var(--ombre-lg);font:13px/1.45 var(--f-ui)}
  .avisdirect span{flex:1}.avisdirect button{flex:none}
  .aide{display:grid;grid-template-columns:230px minmax(0,1fr);gap:32px;align-items:start}.aide nav{position:sticky;top:76px;display:grid;gap:2px;font-size:13px}.aide nav b{font:600 11px var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin-bottom:6px}
  .aide nav a{padding:5px 8px;border-radius:6px;color:var(--text);text-decoration:none}.aide nav a:hover{background:var(--surface2)}.aide nav a:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
  .aide article{max-width:760px;font:15px/1.6 var(--f-ui);color:var(--text)}.aide h1{font:700 30px/1.2 var(--f-title);margin:0 0 12px}.aide h2{font:700 21px/1.25 var(--f-title);margin:36px 0 10px;padding-top:14px;border-top:1px solid var(--line);scroll-margin-top:76px}.aide h3{font:600 16px var(--f-title);margin:22px 0 6px}
  .aide p{margin:0 0 12px}.aide ul,.aide ol{margin:0 0 12px;padding-left:22px}.aide li{margin-bottom:4px}.aide code{font:13px var(--f-mono);padding:1px 5px;border:1px solid var(--line);border-radius:5px;background:var(--surface2)}
  .aide table{width:100%;border-collapse:collapse;margin:0 0 14px;font-size:14px}.aide th,.aide td{padding:7px 10px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}.aide th{font:600 11px var(--f-ui);letter-spacing:.05em;text-transform:uppercase;color:var(--muted);background:var(--surface2)}.aide .tablo{overflow:auto}
  @media (max-width:820px){.aide{grid-template-columns:1fr}.aide nav{position:static;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}}
  @media print{.abarre,.aecran,.adlg,.repere,.repere-anneau,.avisdirect{display:none!important}}`;

  const MOTEUR = ['#btnEviter', 'header', '.tabbar', '.scenariobar', '.wrap', '#loaderr'];
  function montrerMoteur(oui) { MOTEUR.forEach(s => document.querySelectorAll(s).forEach(e => { e.style.display = oui ? '' : 'none'; })); }
  // Signature de l'auteur, en bas des écrans.
  // Le code source d'Atlas : libre, sur GitHub. Montré partout où le site signe.
  let depotAtlas = 'https://github.com/hi3ris/atlas-si';
  const surGithub = () => /^https:\/\/github\.com\//.test(depotAtlas);
  const ICONE_CODE = '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.500 5l-3 14"/>';
  const lienDepot = (classe, id) => h('a', { class: classe || null, id: id || null, href: depotAtlas, target: '_blank', rel: 'noopener' }, icone(ICONE_CODE), surGithub() ? 'Code source sur GitHub' : 'Code source');
  const signature = () => h('span', { class: 'asigne' }, 'Conçu par hibris · ', h('a', { href: 'https://ramses.dagban.tg', target: '_blank', rel: 'noopener' }, 'ramses.dagban.tg'), ' · ', h('a', { href: depotAtlas, target: '_blank', rel: 'noopener', class: 'lien-depot' }, surGithub() ? 'Code source sur GitHub' : 'Code source'));
  function ecran(...contenu) {
    montrerMoteur(false);
    let e = $('aecran');
    if (!e) { e = h('main', { id: 'aecran', class: 'aecran' }); document.body.appendChild(e); }
    e.className = 'aecran';
    const pleinEcran = contenu.some(x => x && x.classList && (x.classList.contains('auth') || x.classList.contains('app')));
    e.replaceChildren(...[...contenu, pleinEcran ? null : h('footer', { class: 'apied', id: 'apied' }, signature())].filter(Boolean));
    return e;
  }
  let barre = null;
  function poserBarre(...contenu) {
    if (!barre) { barre = h('div', { class: 'abarre', id: 'abarre' }); document.body.insertBefore(barre, document.body.firstChild); }
    barre.replaceChildren(h('a', { class: 'logo', href: '#projets', 'aria-label': 'Atlas, retour aux projets' }, h('img', { src: 'assets/atlas-icone.svg', width: 28, height: 28, alt: '' }), h('span', null, 'Atlas')), ...contenu.filter(Boolean));
  }
  // Petite icône au trait (dessin fixe, aucune donnée dedans).
  const icone = d => { const e = h('span', { class: 'ici', 'aria-hidden': 'true' }); e.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; e.style.display = 'inline-flex'; return e; };
  const chevron = () => { const c = icone('<path d="m9 6 6 6-6 6"/>'); c.className = 'chevron'; return c; };
  const initiales = nom => String(nom || '?').trim().split(/\s+/).slice(0, 2).map(m => m[0]).join('').toUpperCase();
  // Menu du compte : nom, rôle sur le projet, comptes (administrateur), déconnexion.
  // Thème sombre : pour l'accueil et les projets. L'éditeur de diagrammes reste clair (lot L9).
  const themeSombre = () => { try { return localStorage.getItem('atlas.theme') === 'sombre'; } catch (x) { return false; } };
  // Le thème vaut partout : accueil, projets et éditeur.
  const appliquerTheme = () => document.body.classList.toggle('dark', themeSombre());
  const ICONES = { lune: '<path d="M20 14.500A8 8 0 0 1 9.500 4 7.500 7.500 0 1 0 20 14.500z"/>', sortie: '<path d="M9 4H5v16h4M15 8l4 4-4 4M19 12H9"/>', comptes: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0M17 5.500a3 3 0 0 1 0 5.500M18.500 14.500A5.500 5.500 0 0 1 21.500 20"/>', agent: '<rect x="5" y="8" width="14" height="11" rx="2.500"/><path d="M12 8V4.500M9.500 13v1.500M14.500 13v1.500M2.500 13v3M21.500 13v3"/>',
    loupe: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', croix: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', import: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>', modele: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    cartes: '<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/>', liste: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    points: '<circle cx="5" cy="12" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="19" cy="12" r="1.300"/>', schema: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h6a4 4 0 0 1 4 4v6"/>', gens: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 6a3 3 0 0 1 0 6M21 20a5 5 0 0 0-3-4.600"/>', horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', reglages: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>' };
  Object.keys(ICONES).forEach(k => { ICONES[k] = ICONES[k].replace(/(\d)\.(\d)00\b/g, '$1.$2'); });
  // Bascule français / anglais (lib/langue.js), si le fichier est chargé.
  const boutonLangue = (classe, id, style) => { if (!window.AtlasLangue) return null; const b = window.AtlasLangue.bouton(classe, id); if (style) b.style.cssText = style; return b; };
  // Menu du compte sur l'accueil : identité, thème, langue, déconnexion.
  function menuAccueil(u, redessiner) {
    const sombre = themeSombre();
    return h('details', { class: 'menu', id: 'menuCompte' },
      h('summary', { class: 'compte', 'aria-label': 'Compte de ' + u.nom }, h('span', { class: 'rond', 'aria-hidden': 'true' }, initiales(u.nom)), h('span', { class: 'nomc' }, u.nom)),
      h('div', { class: 'menulist' },
        h('div', { class: 'menuinfo' }, h('b', null, u.nom), h('small', null, u.email), u.admin ? h('span', { class: 'tag pri', style: 'margin-top:6px;align-self:flex-start' }, 'Administrateur') : null),
        h('span', { class: 'sep' }),
        h('button', { class: 'abtn bascule', type: 'button', id: 'btnTheme', role: 'switch', 'aria-checked': String(sombre), onclick: () => { try { localStorage.setItem('atlas.theme', sombre ? 'clair' : 'sombre'); } catch (x) {} appliquerTheme(true); redessiner(); } }, h('span', { style: 'display:inline-flex;align-items:center;gap:6px' }, icone(ICONES.lune), 'Thème sombre'), h('small', null, sombre ? 'activé' : 'désactivé')),
        boutonLangue('abtn', 'btnLangueCompte'),
        h('button', { class: 'abtn', type: 'button', id: 'btnMonCompte', onclick: ev => { ev.target.closest('details').open = false; dialogueMonCompte(u); } }, icone(ICONES.comptes), 'Mon compte'),
        h('a', { class: 'abtn', href: '#aide', id: 'lienAide' }, icone('<circle cx="12" cy="12" r="8.500"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 1-1 1.700M12 16.500h.01"/>'), 'Aide'),
        lienDepot('abtn', 'lienDepotMenu'),
        h('button', { class: 'abtn', type: 'button', id: 'btnDeconnexion', onclick: async () => { await api('DELETE', '/api/session'); location.hash = ''; location.reload(); } }, icone(ICONES.sortie), 'Se déconnecter')));
  }
  // Sur l'accueil, le moteur ne tourne pas : ce fichier ferme les menus au clic ailleurs et à Échap.
  let menusBranches = false;
  function brancherMenus() {
    if (menusBranches) return; menusBranches = true;
    document.addEventListener('click', ev => { if (window.__arch) return; document.querySelectorAll('details.menu[open]').forEach(d => { if (!d.contains(ev.target)) d.open = false; }); });
    document.addEventListener('keydown', ev => { if (window.__arch || ev.key !== 'Escape') return; const d = document.querySelector('details.menu[open]'); if (d) { d.open = false; const r = d.querySelector('summary'); if (r) r.focus(); } });
  }
  function menuCompte(u, role) {
    return h('details', { class: 'menu', id: 'menuCompte' },
      h('summary', { class: 'avatar', 'aria-label': 'Compte de ' + u.nom, title: u.nom }, initiales(u.nom)),
      h('div', { class: 'menulist' },
        h('div', { class: 'menuinfo' }, h('b', null, u.nom), h('small', null, u.email + (role ? ' · ' + ROLES[role] + ' de ce projet' : ''))),
        h('span', { class: 'sep' }),
        u.admin ? h('button', { class: 'abtn', type: 'button', onclick: () => dialogueComptes() }, 'Comptes') : null,
        h('a', { class: 'abtn', href: '#agents' }, 'Agents'),
        h('button', { class: 'abtn', type: 'button', id: 'btnMonCompte', onclick: () => dialogueMonCompte(u) }, 'Mon compte'),
        boutonLangue('abtn', 'btnLangueCompte'),
        h('a', { class: 'abtn', href: '#aide', id: 'lienAide' }, 'Aide'),
        h('button', { class: 'abtn', type: 'button', onclick: async () => { await api('DELETE', '/api/session'); location.hash = ''; location.reload(); } }, 'Déconnexion')));
  }
  // Remplit la barre d'application du moteur (elle est reconstruite à chaque lancement).
  function poserChrome({ fil, actions, compte, accueil, historique }) {
    const poser = (id, enfants) => { const e = $(id); if (e) e.replaceChildren(...(enfants || []).filter(Boolean)); };
    poser('filServeur', fil); poser('actionsServeur', actions); poser('compte', compte);
    const logo = $('logo'); if (logo) logo.setAttribute('href', accueil || '#');
    const titre = $('btnSuppr'); if (titre) titre.title = 'Supprimer ce diagramme et son historique';
    const hist = $('btnHistorique'); if (hist) { hist.hidden = !historique; if (historique) hist.addEventListener('click', historique); }
  }

  let numeroDialogue = 0;
  function dialogue(titre, construire) {
    const corps = h('div', { class: 'corps' });
    const idTitre = 'dlg-t' + (++numeroDialogue);
    const d = h('dialog', { class: 'adlg', 'aria-labelledby': idTitre }, h('div', { class: 'tete' }, h('h2', { id: idTitre }, titre), h('button', { class: 'abtn', type: 'button', onclick: () => d.close() }, 'Fermer')), corps);
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d);
    d.showModal();
    const rafraichir = () => Promise.resolve(construire(corps, rafraichir, d)).catch(x => corps.replaceChildren(h('p', { class: 'aerr' }, x.message)));
    rafraichir();
    return d;
  }
  // Formulaire : désactive le bouton pendant l'envoi et affiche l'erreur du serveur.
  function formulaire(champs, libelle, envoyer) {
    const err = h('div', { class: 'aerr', role: 'alert' });
    const bouton = h('button', { class: 'abtn principal', type: 'submit' }, libelle);
    const f = h('form', { class: 'aform', onsubmit: async ev => {
      ev.preventDefault(); err.textContent = ''; bouton.disabled = true;
      try { await envoyer(Object.fromEntries(new FormData(f))); } catch (x) { err.textContent = x.message + (Array.isArray(x.details) ? '\n· ' + x.details.slice(0, 6).join('\n· ') : ''); }
      bouton.disabled = false;
    } }, ...champs, err, bouton);
    return f;
  }
  const champ = (libelle, nom, attrs) => h('label', null, libelle, h('input', Object.assign({ name: nom, required: true }, attrs)));
  const aller = hash => { if (location.hash === '#' + hash || (!hash && !location.hash)) location.reload(); else location.hash = hash; };

  // Nom, description et mention de diffusion d'un projet (propriétaire).
  function dialogueProjet(projet, apres) {
    dialogue('Paramètres du projet', (corps, rafraichir, d) => {
      const confirmation = h('input', { id: 'confirmeSuppression', 'aria-label': 'Nom du projet, pour confirmer', autocomplete: 'off', placeholder: projet.nom });
      const supprimer = h('button', { class: 'abtn danger', type: 'button', id: 'btnSupprimerProjet', disabled: true, onclick: async () => { try { await api('DELETE', `/api/projets/${projet.id}`); d.close(); aller('projets'); } catch (x) { alert('Projet non supprimé.\n' + x.message); } } }, 'Supprimer le projet');
      const vider = h('button', { class: 'abtn danger', type: 'button', id: 'btnViderProjet', disabled: true, onclick: async () => { try { const r = await api('POST', `/api/projets/${projet.id}/vider`); d.close(); alert(r.diagrammes + ' diagramme' + (r.diagrammes > 1 ? 's retirés.' : ' retiré.') + ' Le projet et ses membres sont gardés.'); aller('projet/' + projet.id); } catch (x) { alert('Projet non vidé.\n' + x.message); } } }, 'Vider le projet');
      confirmation.addEventListener('input', () => { supprimer.disabled = vider.disabled = confirmation.value.trim() !== projet.nom; });
      // Webhooks : prévenir une adresse quand il se passe quelque chose dans le projet. Jamais de contenu, seulement un lien.
      const NOMS_EV = { 'version.creee': 'Nouvelle version', 'ecart.clos': 'Point ouvert clos', 'flux.a_confirmer': 'Flux passé « à confirmer »', 'proposition.deposee': 'Proposition déposée', 'derive.detectee': 'Dérive détectée' };
      const zoneWebhooks = h('section', { id: 'zoneWebhooks', 'aria-labelledby': 'titreWebhooks', style: 'margin-top:18px' });
      async function chargerWebhooks(message) {
        let r; try { r = await api('GET', `/api/projets/${projet.id}/webhooks`); } catch (x) { return zoneWebhooks.replaceChildren(); }
        const cases = r.evenements.map(e => h('label', { style: 'display:flex;align-items:center;gap:6px;font-weight:400' }, h('input', { type: 'checkbox', name: 'ev', value: e, checked: e === 'version.creee' }), NOMS_EV[e] || e));
        const url = h('input', { type: 'url', id: 'webhookUrl', placeholder: 'https://exemple.org/atlas', maxLength: 500, 'aria-label': 'Adresse du webhook' });
        const etat = w => w.dernier_le ? (w.dernier_statut >= 200 && w.dernier_statut < 300 ? 'dernier envoi réussi le ' + dateFr(w.dernier_le) : 'dernier envoi en échec le ' + dateFr(w.dernier_le) + (w.dernier_message ? ' : ' + w.dernier_message : '')) : 'jamais envoyé';
        zoneWebhooks.replaceChildren(h('h3', { id: 'titreWebhooks' }, 'Webhooks'),
          h('p', { class: 'm', style: 'margin:0 0 8px' }, 'Atlas prévient une adresse quand il se passe quelque chose dans ce projet. Le message porte l’événement et un lien, jamais le contenu d’un diagramme. Il est signé (en-tête X-Atlas-Signature).'),
          message || null,
          r.webhooks.length ? h('div', { id: 'listeWebhooks' }, r.webhooks.map(w => h('div', { class: 'aligne', 'data-webhook': w.url },
            h('div', { class: 'g' }, h('b', { style: 'overflow-wrap:anywhere' }, w.url), h('div', { class: 'm' }, w.evenements.map(e => NOMS_EV[e] || e).join(', ') + ' · ' + etat(w))),
            h('button', { class: 'abtn', type: 'button', 'data-action': 'essai', onclick: async () => { try { const x = await api('POST', `/api/webhooks/${w.id}/essai`); chargerWebhooks(h('p', { class: x.reussi ? 'aok' : 'aerr', role: 'status' }, x.reussi ? 'Essai reçu par ' + w.url + '.' : 'Essai en échec : ' + (x.message || 'réponse ' + x.statut))); } catch (e) { alert('Essai impossible.\n' + e.message); } } }, 'Essayer'),
            h('button', { class: 'abtn danger', type: 'button', 'data-action': 'retirer', onclick: async () => { if (!confirm('Retirer ce webhook ?')) return; try { await api('DELETE', `/api/webhooks/${w.id}`); chargerWebhooks(); } catch (e) { alert('Webhook non retiré.\n' + e.message); } } }, 'Retirer')))) : null,
          r.disponible ? h('div', { class: 'rang', style: 'flex-wrap:wrap;gap:8px;margin-top:8px' }, url, h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px 14px;flex-basis:100%' }, cases),
            h('button', { class: 'abtn', type: 'button', id: 'btnAjouterWebhook', onclick: async () => { try { const x = await api('POST', `/api/projets/${projet.id}/webhooks`, { url: url.value, evenements: cases.map(l => l.firstChild).filter(i => i.checked).map(i => i.value) });
              chargerWebhooks(h('div', { class: 'secret', role: 'status', style: 'border:1px dashed var(--accent);border-radius:10px;padding:10px;display:grid;gap:6px' }, h('b', null, 'Webhook ajouté. Copiez son secret de signature maintenant : il ne sera plus affiché.'), h('code', { id: 'secretWebhook', style: 'word-break:break-all' }, x.secret))); } catch (e) { alert('Webhook non ajouté.\n' + e.message); } } }, 'Ajouter le webhook'))
            : h('p', { class: 'm' }, 'Indisponible : le serveur doit avoir ATLAS_CLE_SECRETS pour chiffrer le secret de signature.'));
      }
      corps.replaceChildren(formulaire([
        champ('Nom du projet', 'nom', { maxLength: 120, value: projet.nom, id: 'champNomProjet' }),
        h('label', null, 'Description (facultative)', h('input', { name: 'description', maxLength: 2000, value: projet.description || '' })),
        h('label', null, 'Mention de diffusion (facultative)', h('input', { name: 'diffusion', maxLength: 80, value: projet.diffusion || '', placeholder: 'Ex. DIFFUSION RESTREINTE' })),
      ], 'Enregistrer', async v => { const r = await api('PATCH', `/api/projets/${projet.id}`, v); Object.assign(projet, r.projet); d.close(); if (apres) apres(projet); }),
        h('section', { class: 'azone', 'aria-labelledby': 'titreZone' }, h('h3', { id: 'titreZone' }, 'Zone sensible'),
          h('p', { class: 'm', style: 'margin:0' }, '« Vider » retire tous les diagrammes et leur historique, et garde le projet et ses membres. « Supprimer » efface tout, liens de partage compris. Les deux sont définitifs. Pour confirmer, saisissez le nom du projet.'),
          confirmation, h('div', { class: 'aactions', style: 'margin:0' }, vider, supprimer)),
        zoneWebhooks);
      chargerWebhooks();
      const c = corps.querySelector('#champNomProjet'); if (c) { c.focus(); c.select(); }
    });
  }
  const crayon = () => icone('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.500 6.500 4 4"/>');

  // ---------- Écrans ----------
  // ---------- Planche d'accueil : connexion et double authentification ----------
  let arreterGlobe = null, versionAtlas = '';
  const ICO = { alerte: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>', horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.5"/>', soleil: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.100M4.9 19.1 7 17M17 7l2.1-2.1"/>' };
  // La planche : cadre gradué, globe qui tourne, graduations, et un cartouche de titre. Renvoie le corps du cartouche.
  // Cadre des écrans d'accès (connexion, création de compte, double authentification) : deux volets.
  // Renvoie la zone où l'écran pose son titre et son formulaire.
  const ACCROCHE = 'Votre SI, cartographié.';
  function planche({ large = false } = {}) {
    if (barre) { barre.remove(); barre = null; }
    if (arreterGlobe) arreterGlobe();
    const coord = t => h('span', { class: 'coord' }, t);
    const globe = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); globe.setAttribute('class', 'globe ax-globe');
    const releve = coord('');
    const corps = h('div', { class: 'inner' + (large ? ' large' : ''), id: 'cx-corps' });
    const carte = (nom, couleur, x, y, allume) => h('div', { class: 'mock-card' + (allume ? ' hot' : ''), style: `left:${x}px;top:${y}px` }, h('i', { style: 'background:var(--' + couleur + ')' }), nom);
    const traits = h('span', null); traits.innerHTML = '<svg viewBox="0 0 560 262" fill="none" stroke="var(--edgeline)" stroke-width="1.4"><path d="M116 108v40M116 182v37" stroke="var(--brand-ocre)" stroke-width="2"/><path d="M288 108v40M178 236h54" stroke-dasharray="4 3"/></svg>';
    const atout = (dessin, titre, texte) => h('div', { class: 'feat' }, icone(dessin), h('span', null, h('b', null, titre), h('br'), texte));
    const e = ecran(h('div', { class: 'auth' },
      h('section', { class: 'auth-form' },
        h('div', { class: 'auth-marque' }, h('img', { src: 'assets/atlas-icone.svg', width: 30, height: 30, alt: '' }), h('span', null, 'Atlas'), boutonLangue('linkbtn', 'btnLangueCx', 'margin-left:auto;font-size:13px;font-weight:500')),
        corps,
        h('p', { class: 'auth-libre', id: 'cx-libre' }, 'Atlas est libre : installez-le chez vous, lisez le code, contribuez. ', lienDepot('linkbtn', 'lienDepotCx')),
        h('div', { class: 'auth-pied' }, h('span', { id: 'cx-version' }, 'Atlas' + (versionAtlas ? ' ' + versionAtlas : '') + ' ', h('a', { href: depotAtlas, target: '_blank', rel: 'noopener' }, '· logiciel libre (AGPL-3.0)')), signature(), releve)),
      // Panneau de marque : décoratif, donc masqué aux lecteurs d'écran. Il disparaît sous 860 px.
      h('aside', { class: 'auth-aside', 'aria-hidden': 'true' }, globe,
        h('div', { class: 'auth-texte' }, coord('ATLAS · ARCHITECTURE SI'), h('h2', { id: 'cx-accroche' }, ACCROCHE),
          h('p', null, 'Importez votre matrice de flux : Atlas dessine le schéma, l’architecture et la matrice. Vous n’avez plus qu’à retoucher.')),
        h('div', { class: 'mock' },
          h('div', { class: 'mock-bar' }, h('i'), h('i'), h('i'), h('b', null, 'Boutique en ligne'), h('span', null, '· Flux principaux')),
          h('div', { class: 'mock-band', style: 'top:50px;height:70px' }, h('span', null, 'Utilisateurs')),
          h('div', { class: 'mock-band', style: 'top:126px;height:70px' }, h('span', null, 'Périmètre')),
          h('div', { class: 'mock-band', style: 'top:202px;height:54px' }, h('span', null, 'Applications')),
          traits.firstChild,
          carte('Clients', 'internet', 54, 74, true), carte('Administrateurs', 'internet', 226, 74), carte('Pare-feu', 'edge', 54, 148, true), carte('Bastion SSH', 'edge', 226, 148), carte('Serveur web', 'app', 54, 219, true), carte('API', 'app', 232, 219),
          h('div', { class: 'mock-fiche' }, h('b', null, 'Pare-feu applicatif'), h('span', null, ':443 TLS · filtrage'), h('em', null, 'Ouvert')),
          h('div', { class: 'mock-etape' }, h('i'), 'Simulation · étape 3 sur 5')),
        h('div', { class: 'feats' },
          atout('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>', 'Import', 'Excel ou CSV, schéma généré.'),
          atout('<path d="M8 5v14l11-7z"/>', 'Simulation', 'Rejouez un flux pas à pas.'),
          atout('<circle cx="18" cy="5.500" r="2.500"/><circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="18.500" r="2.500"/><path d="m8.200 10.800 7.600-4.100M8.200 13.200l7.600 4.100"/>', 'Partage', 'Liens en lecture seule.')))));
    e.className = 'aecran planche';
    arreterGlobe = window.AtlasGlobe.monter(globe, { releve });
    return corps;
  }
  const titrePlanche = (titre, sous) => [h('div', { class: 'auth-titre' }, h('h1', { id: 'cx-title' }, titre), sous ? h('p', { class: 'sous' }, sous) : null)];
  const champPlanche = (libelle, attrs, aide) => { const id = attrs.id || 'cx-' + attrs.name; return h('div', { class: 'fld lg' }, h('label', { for: id }, libelle), h('input', Object.assign({ id, required: true, 'aria-describedby': aide ? id + '-aide' : null }, attrs)), aide ? h('span', { class: 'help', id: id + '-aide' }, icone(ICO.info), aide) : null); };
  // Mot de passe avec un bouton « Afficher / Masquer ».
  function champMotDePasse(nouveau) {
    const id = 'cx-motDePasse';
    const saisie = h('input', { id, name: 'motDePasse', type: 'password', required: true, autocomplete: nouveau ? 'new-password' : 'current-password', minLength: nouveau ? 10 : null, 'aria-describedby': nouveau ? id + '-aide' : null });
    const bascule = h('button', { type: 'button', class: 'pw-toggle', 'aria-pressed': 'false', 'aria-controls': id, onclick: () => { const montrer = saisie.type === 'password'; saisie.type = montrer ? 'text' : 'password'; bascule.setAttribute('aria-pressed', String(montrer)); bascule.textContent = montrer ? 'Masquer' : 'Afficher'; } }, 'Afficher');
    return h('div', { class: 'fld lg' }, h('label', { for: id }, 'Mot de passe'), h('div', { class: 'pw' }, saisie, bascule), nouveau ? h('span', { class: 'help', id: id + '-aide' }, icone(ICO.info), '10 caractères au moins.') : null);
  }
  // Formulaire du cartouche : champs gelés et bouton animé pendant l'envoi, message du serveur en bandeau.
  // Trop d'essais : les champs restent gelés, comme sur la maquette.
  function formulairePlanche(champs, libelle, enCours, envoyer) {
    const bandeau = h('div', { class: 'cx-alerte' }), annonce = h('span', { class: 'sr-only', role: 'status' });
    const bouton = h('button', { class: 'abtn principal cx-cta', type: 'submit' }, libelle);
    const f = h('form', { class: 'cx-form', 'aria-labelledby': 'cx-title', onsubmit: async ev => {
      ev.preventDefault(); bandeau.replaceChildren();
      const valeurs = Object.fromEntries(new FormData(f)), geles = [...f.querySelectorAll('input,button')];
      geles.forEach(x => { x.disabled = true; });
      f.setAttribute('aria-busy', 'true'); bouton.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), enCours); annonce.textContent = enCours;
      let bloque = false;
      try { await envoyer(valeurs); }
      catch (x) {
        bloque = x.statut === 429;
        const attente = bloque || /expiré/.test(x.message);
        bandeau.replaceChildren(h('div', { class: 'alert ' + (attente ? 'warn' : 'dng'), role: 'alert' }, icone(attente ? ICO.horloge : ICO.alerte), h('span', null, x.message + (Array.isArray(x.details) ? '\n· ' + x.details.slice(0, 6).join('\n· ') : ''))));
      }
      f.removeAttribute('aria-busy'); annonce.textContent = ''; bouton.replaceChildren(libelle);
      if (!bloque) { geles.forEach(x => { x.disabled = false; }); const premier = f.querySelector('input'); if (bandeau.firstChild && premier) premier.focus(); }
    } }, bandeau, ...champs, bouton, annonce);
    return f;
  }
  function ecranConnexion(etat) {
    const premier = !etat.initialise, ouvertes = etat.initialise && ['ouverte', 'libre'].includes(etat.inscription);
    const corps = planche();
    const ATTENTES = { confirmation: ['Confirmez votre adresse', etat.inscription === 'libre' ? 'Un message vient de vous être envoyé. Ouvrez le lien qu’il contient pour ouvrir votre compte.' : 'Un message vient de vous être envoyé. Ouvrez le lien qu’il contient : un administrateur validera ensuite votre compte.'],
      validation: ['Demande enregistrée', 'Votre compte attend la validation d’un administrateur. Vous pourrez vous connecter dès qu’il l’aura ouvert.'] };
    const message = (titre, texte) => { corps.replaceChildren(...titrePlanche(titre, texte), h('p', { class: 'cx-bascule' }, h('button', { type: 'button', class: 'linkbtn', id: 'btnRetourConnexion', onclick: () => afficher('connexion') }, 'Revenir à la connexion'))); corps.dataset.mode = 'message'; const t = corps.querySelector('h1'); if (t) { t.tabIndex = -1; t.focus(); } };
    const afficher = mode => {
      if (mode === 'oubli') {
        corps.replaceChildren(...titrePlanche('Mot de passe oublié', 'Donnez l’adresse de votre compte. Vous recevrez un lien pour choisir un nouveau mot de passe.'),
          formulairePlanche([champPlanche('Adresse e-mail', { name: 'email', type: 'email', autocomplete: 'username', placeholder: 'vous@organisation.org' })], 'Recevoir le lien', 'Envoi…',
            async v => { await api('POST', '/api/mot-de-passe/oubli', v); message('Vérifiez votre boîte', 'Si un compte existe pour cette adresse, un message vient d’y être envoyé. Le lien vaut une heure.'); }),
          h('p', { class: 'cx-bascule' }, h('button', { type: 'button', class: 'linkbtn', id: 'btnRetourConnexion', onclick: () => afficher('connexion') }, 'Revenir à la connexion')));
        corps.dataset.mode = mode; return;
      }
      const creation = mode !== 'connexion';
      const lien = (texte, libelle, vers) => h('p', { class: 'cx-bascule' }, texte + ' ', h('button', { type: 'button', class: 'linkbtn', id: 'btnBasculeCompte', onclick: () => afficher(vers) }, libelle));
      corps.replaceChildren(...[
        mode === 'premier' ? h('span', { class: 'tag acc' }, icone(ICO.soleil), 'Premier lancement') : null,
        ...(mode === 'premier' ? titrePlanche('Créez le compte administrateur', 'Aucun compte n’existe encore. Le premier compte créé devient administrateur : il gère les comptes et les inscriptions.')
          : titrePlanche(mode === 'inscription' ? 'Créez votre compte' : 'Connectez-vous à Atlas', mode === 'inscription' ? (etat.inscription === 'libre' ? 'Vous confirmerez votre adresse par courriel, puis vous pourrez vous connecter.' : etat.courriel ? 'Vous confirmerez votre adresse par courriel, puis un administrateur validera votre compte.' : 'Un administrateur validera votre compte avant votre première connexion.') : 'Ouvrez vos projets et vos diagrammes.')),
        formulairePlanche([
          creation ? champPlanche('Nom', { name: 'nom', autocomplete: 'name', maxLength: 80 }) : null,
          champPlanche('Adresse e-mail', { name: 'email', type: 'email', autocomplete: creation ? 'email' : 'username', placeholder: 'vous@organisation.org' }),
          champMotDePasse(creation),
        ].filter(Boolean), mode === 'premier' ? 'Créer le compte administrateur' : creation ? 'Créer le compte' : 'Se connecter', creation ? 'Création…' : 'Connexion…',
        async v => { const r = await api('POST', creation ? '/api/comptes' : '/api/session', v); if (r && r.attente && ATTENTES[r.attente]) return message(...ATTENTES[r.attente]); location.reload(); }),
        !creation && etat.courriel ? h('p', { class: 'cx-bascule' }, h('button', { type: 'button', class: 'linkbtn', id: 'btnOubli', onclick: () => afficher('oubli') }, 'Mot de passe oublié ?')) : null,
        ouvertes ? (creation ? lien('Vous avez un compte ?', 'J’ai déjà un compte', 'connexion') : lien('Pas encore de compte ?', 'Créer un compte', 'inscription')) : null,
      ].filter(Boolean));
      corps.dataset.mode = mode;
    };
    afficher(premier ? 'premier' : 'connexion');
    return { message, afficher };
  }
  // Liens reçus par courriel : confirmer son adresse, choisir un nouveau mot de passe.
  async function ecranLienCourriel(etat, params) {
    const nettoyer = () => history.replaceState(null, '', location.pathname);
    const cx = ecranConnexion(etat);
    if (params.has('confirmer')) {
      try { const r = await api('POST', '/api/comptes/confirmer', { jeton: params.get('confirmer') }); nettoyer();
        cx.message('Adresse confirmée', r.attente === 'validation' ? 'Merci. Votre compte attend maintenant la validation d’un administrateur : vous recevrez un message dès qu’il sera ouvert.' : 'Merci. Vous pouvez vous connecter.'); }
      catch (x) { nettoyer(); cx.message('Lien non valable', x.message); }
      return;
    }
    const jeton = params.get('reinitialiser'), corps = document.getElementById('cx-corps');
    corps.replaceChildren(...titrePlanche('Choisissez un nouveau mot de passe', 'Dix caractères au moins. Vos sessions ouvertes seront fermées ; votre double authentification reste demandée.'),
      formulairePlanche([champMotDePasse(true)], 'Changer le mot de passe', 'Enregistrement…',
        async v => { await api('POST', '/api/mot-de-passe/reinitialiser', { jeton, motDePasse: v.motDePasse }); nettoyer(); cx.message('Mot de passe changé', 'Vous pouvez vous connecter avec votre nouveau mot de passe.'); }),
      h('p', { class: 'cx-bascule' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => { nettoyer(); cx.afficher('connexion'); } }, 'Revenir à la connexion')));
    corps.dataset.mode = 'reinitialiser';
  }

  // ---------- Double authentification (obligatoire), sur la même planche ----------
  const sortie = u => h('p', { class: 'cx-bascule' }, u.email + ' · ', h('button', { type: 'button', class: 'linkbtn', id: 'btnSortieA2f', onclick: async () => { await api('DELETE', '/api/session'); location.hash = ''; location.reload(); } }, 'Se déconnecter'));
  const champCode = libelle => champPlanche(libelle, { name: 'code', id: 'champCodeA2f', autocomplete: 'one-time-code', inputMode: 'numeric', autocapitalize: 'off', spellcheck: false, maxLength: 24 });
  // Première connexion : lier une application d'authentification, puis garder les codes de secours.
  async function ecranA2fConfigurer(u) {
    const conf = await api('GET', '/api/a2f/configuration');
    const corps = planche({ large: true });
    const qr = h('div', { class: 'qr', id: 'qrA2f' }); qr.innerHTML = window.AtlasQr.svg(conf.adresse, { titre: 'Code QR à scanner avec votre application d’authentification' });
    const cle = conf.secret.replace(/(.{4})/g, '$1 ').trim();
    const copie = h('button', { class: 'abtn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(conf.secret); copie.textContent = 'Clé copiée'; } catch (x) { copie.textContent = 'Copie impossible : recopiez la clé'; } } }, 'Copier la clé');
    corps.replaceChildren(h('div', { class: 'a2f' },
      ...titrePlanche('Protégez votre compte', 'Atlas demande un second code à chaque connexion, en plus du mot de passe. Il vient d’une application sur votre téléphone.'),
      h('ol', null,
        h('li', null, 'Installez une application d’authentification si vous n’en avez pas : Aegis, FreeOTP, Google Authenticator, Microsoft Authenticator…'),
        h('li', null, 'Dans l’application, ajoutez un compte et scannez ce code.', qr,
          h('span', null, 'Impossible de scanner ? Saisissez cette clé à la main :'), h('span', { class: 'cle' }, h('code', { id: 'cleA2f', 'data-secret': conf.secret }, cle), copie)),
        h('li', null, 'Saisissez le code à 6 chiffres affiché par l’application.')),
      formulairePlanche([champCode('Code à 6 chiffres')], 'Activer la double authentification', 'Vérification…', async v => { const r = await api('POST', '/api/a2f/activer', v); ecranA2fCodes(u, r.codes); }),
      sortie(u)));
    $('champCodeA2f').focus();
  }
  function ecranA2fCodes(u, codes) {
    const corps = planche({ large: true });
    const suite = h('button', { class: 'abtn principal cx-cta', type: 'button', id: 'btnSuiteA2f', disabled: true, onclick: () => location.reload() }, 'Continuer');
    const texte = 'Atlas — codes de secours de ' + u.email + '\n' + 'Chaque code ne sert qu’une fois.\n\n' + codes.join('\n') + '\n';
    const copie = h('button', { class: 'abtn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(codes.join('\n')); copie.textContent = 'Codes copiés'; } catch (x) { copie.textContent = 'Copie impossible : notez-les'; } } }, 'Copier');
    const fichier = h('a', { class: 'abtn', href: URL.createObjectURL(new Blob([texte], { type: 'text/plain;charset=utf-8' })), download: 'atlas-codes-de-secours.txt' }, 'Télécharger');
    corps.replaceChildren(h('div', { class: 'a2f' },
      ...titrePlanche('Gardez vos codes de secours', 'La double authentification est activée. Si vous perdez votre téléphone, un de ces codes remplace le code de l’application. Chacun ne sert qu’une fois.'),
      h('ul', { class: 'codes', id: 'codesSecours' }, codes.map(c => h('li', null, c))),
      h('div', { class: 'aactions', style: 'margin:0' }, copie, fichier),
      h('p', { class: 'note' }, 'Ils ne seront plus jamais affichés. Rangez-les dans un gestionnaire de mots de passe ou sur papier, pas dans votre boîte e-mail.'),
      h('label', { class: 'coche' }, h('input', { type: 'checkbox', id: 'cocheCodes', onchange: ev => { suite.disabled = !ev.target.checked; } }), 'J’ai mis ces codes en lieu sûr.'),
      suite));
  }
  // Connexions suivantes : le code de l'application, ou un code de secours.
  function ecranA2fVerifier(u) {
    const corps = planche();
    corps.replaceChildren(
      ...titrePlanche('Code de vérification', 'Ouvrez votre application d’authentification et saisissez le code à 6 chiffres du compte Atlas.'),
      formulairePlanche([champCode('Code à 6 chiffres, ou code de secours')], 'Vérifier', 'Vérification…', async v => {
        const r = await api('POST', '/api/a2f/verifier', v);
        if (r.secours) alert('Code de secours accepté. Il vous en reste ' + r.codesRestants + '.' + (r.codesRestants < 3 ? '\nDemandez à un administrateur de réinitialiser votre double authentification pour en obtenir de nouveaux.' : ''));
        location.reload();
      }),
      h('p', { class: 'note', style: 'font-size:13px;color:var(--muted);margin:0' }, 'Téléphone perdu ? Saisissez un de vos codes de secours à la place. Plus de code de secours : un administrateur peut réinitialiser votre double authentification.'),
      sortie(u));
    $('champCodeA2f').focus();
  }

  // ---------- Aide : le guide d'utilisation (docs/guide.md), mis en page ----------
  // Lecture d'un Markdown simple : titres, paragraphes, listes, tableaux, `code`, **gras**, [liens](adresse).
  // Tout passe par des nœuds de texte : rien du fichier n'est interprété comme du HTML.
  function enLigne(texte) {
    const sortie = [], re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
    let i = 0;
    for (let m; (m = re.exec(texte));) {
      if (m.index > i) sortie.push(texte.slice(i, m.index));
      if (m[1] != null) sortie.push(h('code', null, m[1]));
      else if (m[2] != null) sortie.push(h('strong', null, m[2]));
      else sortie.push(/^(https?:\/\/|#|\/)/.test(m[4]) ? h('a', { href: m[4] }, m[3]) : m[3]);
      i = m.index + m[0].length;
    }
    if (i < texte.length) sortie.push(texte.slice(i));
    return sortie;
  }
  function lireMarkdown(md) {
    const L = String(md || '').replace(/\r/g, '').split('\n'), blocs = [], sommaire = [];
    const cases = l => l.trim().replace(/^\||\|$/g, '').split('|').map(x => x.trim());
    for (let i = 0; i < L.length;) {
      const l = L[i];
      if (!l.trim()) { i++; continue; }
      const t = /^(#{1,3})\s+(.*)$/.exec(l);
      if (t) {
        const n = t[1].length, id = n === 2 ? 'aide-' + (sommaire.length + 1) : null;
        if (n === 2) sommaire.push([id, t[2]]);
        blocs.push(h('h' + n, { id }, enLigne(t[2]))); i++; continue;
      }
      if (/^\|/.test(l) && /^\|[\s:|-]+\|?$/.test(L[i + 1] || '')) {
        const tete = cases(l), lignes = []; i += 2;
        while (i < L.length && /^\|/.test(L[i])) lignes.push(cases(L[i++]));
        blocs.push(h('div', { class: 'tablo' }, h('table', null, h('thead', null, h('tr', null, tete.map(c => h('th', { scope: 'col' }, enLigne(c))))), h('tbody', null, lignes.map(r => h('tr', null, r.map(c => h('td', null, enLigne(c)))))))));
        continue;
      }
      const puce = /^(\s*)(-|\d+\.)\s+(.*)$/.exec(l);
      if (puce) {
        const ordonnee = /\d/.test(puce[2]), items = [];
        while (i < L.length) { const m = /^(\s*)(-|\d+\.)\s+(.*)$/.exec(L[i]); if (!m || /\d/.test(m[2]) !== ordonnee) break; items.push(h('li', null, enLigne(m[3]))); i++; }
        blocs.push(h(ordonnee ? 'ol' : 'ul', null, items)); continue;
      }
      const para = [l.trim()]; i++;
      while (i < L.length && L[i].trim() && !/^(#{1,3}\s|\||\s*(-|\d+\.)\s)/.test(L[i])) para.push(L[i++].trim());
      blocs.push(h('p', null, enLigne(para.join(' '))));
    }
    return { blocs, sommaire };
  }
  async function ecranAide(u) {
    barreUtilisateur(u, h('a', { class: 'abtn', href: '#projets' }, '← Projets'));
    let texte;
    try { const r = await fetch('/guide.md', { credentials: 'same-origin' }); if (!r.ok) throw new Error('Erreur ' + r.status); texte = await r.text(); }
    catch (x) { ecran(h('h1', null, 'Aide'), h('p', { class: 'aerr' }, 'Le guide n’a pas pu être chargé. ' + x.message)); return; }
    const { blocs, sommaire } = lireMarkdown(texte);
    // Les liens du sommaire font défiler la page : l'adresse (#aide) ne change pas, le routeur n'est pas dérangé.
    const aller = id => ev => { ev.preventDefault(); const c = document.getElementById(id); if (c) { c.tabIndex = -1; c.scrollIntoView({ block: 'start' }); c.focus({ preventScroll: true }); } };
    const e = ecran(h('div', { class: 'pj-main' }, h('div', { class: 'aide', id: 'aide' },
      h('nav', { 'aria-label': 'Sommaire du guide' }, h('b', null, 'Sommaire'), sommaire.map(([id, titre]) => h('a', { href: '#aide', onclick: aller(id) }, titre))),
      h('article', null, blocs))));
    e.className = 'aecran table';
    document.title = 'Aide · Atlas';
  }

  // ---------- Agents : prompt à copier et jetons d'accès ----------
  // Le prompt ne contient jamais le jeton : l'agent le lit dans la variable d'environnement ATLAS_JETON.
  const promptAgent = site => [
    'Tu peux lire, créer et modifier des diagrammes d’architecture dans Atlas, à l’adresse ' + site + '.',
    '',
    '1. Authentifie chaque requête avec l’en-tête « Authorization: Bearer $ATLAS_JETON ». Le jeton est dans la variable d’environnement ATLAS_JETON. Ne l’affiche jamais et ne l’écris dans aucun fichier.',
    '2. Lis d’abord le guide, avec ce même en-tête : GET ' + site + '/agents.md. Il décrit le format d’un diagramme, les routes de l’API et les règles. Il fait foi.',
    '3. Vérifie tes droits : GET ' + site + '/api/session (lecture seule ou écriture, un projet ou tous).',
    '4. Pour créer un diagramme, ne calcule pas la mise en page : envoie la liste des flux (ou du Mermaid, du draw.io, un fichier Docker Compose, des manifestes Kubernetes, une sortie Nmap ou du Terraform) à POST /api/diagrammes/composer. Atlas place les cartes et crée les couches, la matrice et les simulations. Lis le rapport renvoyé.',
    '5. Pour modifier un diagramme : lis-le, change seulement ce qui est demandé, garde tout le reste, et renvoie-le avec son numéro de version. En cas de conflit (409), relis-le et recommence : n’écrase jamais.',
    '6. Avant d’enregistrer, contrôle le diagramme avec POST /api/diagrammes/controler et corrige les erreurs. Mets un commentaire d’une phrase.',
    '7. Renseigne ce qui sert à la personne : le statut des flux, une fiche par carte, et les points ouverts (ce qui reste à décider). Un point réglé passe à « clos », il n’est pas supprimé.',
    '8. Tu ne peux rien supprimer, ni partager. N’invente pas de ports, d’adresses ni de noms de serveurs : mets « à confirmer » et ajoute un point ouvert.',
    '9. À la fin, dis-moi ce que tu as créé ou modifié, avec le lien ' + site + '/#<identifiant du diagramme>.',
  ].join('\n');
  // Filigrane nominatif : sur un projet TLP:RED, le nom de la personne et la date couvrent l'écran et l'impression.
  // Une capture ou une copie papier dit ainsi d'où elle vient. Il ne gêne ni le clic ni le lecteur d'écran.
  const estRouge = d => /TLP\s*:?\s*(RED|ROUGE)\b/i.test(String(d || ''));
  function poserFiligrane(u, projet) {
    const ancien = document.getElementById('afiligrane'); if (ancien) ancien.remove();
    if (!projet || !estRouge(projet.diffusion)) return;
    const texte = (u.nom + ' · ' + u.email + ' · ' + new Date().toLocaleDateString('fr-FR') + ' · TLP:RED').replace(/[<>&"']/g, ' ');
    const motif = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="220"><text x="20" y="130" transform="rotate(-18 260 110)" font-family="sans-serif" font-size="15" fill="rgba(179,38,30,.17)">${texte}</text></svg>`;
    document.body.appendChild(h('div', { id: 'afiligrane', 'aria-hidden': 'true', 'data-texte': texte, style: 'position:fixed;inset:0;z-index:55;pointer-events:none;background-image:url("data:image/svg+xml,' + encodeURIComponent(motif) + '");-webkit-print-color-adjust:exact;print-color-adjust:exact' }));
  }
  // Propositions d'un agent sur un diagramme : ce qui changerait, puis accepter ou refuser.
  function dialoguePropositions(diag) {
    let change = false;
    const d = dialogue('Propositions sur « ' + diag.nom + ' »', async (corps, rafraichir) => {
      const { propositions } = await api('GET', `/api/diagrammes/${diag.id}/propositions`);
      const detail = x => { const D = x.differences, L = [];
        const dire = (titre, liste, f) => { if (liste && liste.length) L.push(h('li', null, h('b', null, titre + ' : '), liste.map(f).join(', '))); };
        dire('Cartes ajoutées', D.cartes.ajoutes, c => c.nom || c.id); dire('Cartes supprimées', D.cartes.supprimes, c => c.nom || c.id); dire('Cartes modifiées', D.cartes.modifies, c => (c.nom || c.id) + ' (' + Object.keys(c.champs).join(', ') + ')');
        dire('Flux ajoutés', D.flux.ajoutes, f => f.flux + (f.port ? ' · ' + f.port : '')); dire('Flux supprimés', D.flux.supprimes, f => f.flux); dire('Flux modifiés', D.flux.modifies, f => f.flux + ' (' + Object.keys(f.champs).join(', ') + ')');
        dire('Fiches modifiées', D.fiches.modifiees, x2 => x2); dire('Points ouverts ajoutés', D.ecarts.ajoutes, x2 => x2); dire('Points clos', D.ecarts.clos, x2 => x2); dire('Points supprimés', D.ecarts.supprimes, x2 => x2);
        return L.length ? h('ul', { style: 'margin:6px 0;padding-left:18px;font-size:13px' }, L) : h('p', { class: 'm' }, D.resume); };
      const agir = async (x, quoi) => { try { await api('POST', `/api/propositions/${x.id}/${quoi}`); change = change || quoi === 'accepter'; await rafraichir(); } catch (e) { alert((quoi === 'accepter' ? 'Proposition non acceptée.' : 'Proposition non refusée.') + '\n' + e.message); await rafraichir(); } };
      corps.replaceChildren(
        h('p', { class: 'm' }, 'Un agent dont l’accès est « propositions seulement » ne modifie pas le diagramme : il propose. Accepter crée une nouvelle version ; l’ancienne reste dans l’historique.'),
        propositions.length ? h('div', { id: 'listePropositions' }, propositions.map(x => h('div', { class: 'aligne', 'data-proposition': x.id, style: 'align-items:flex-start' },
          h('div', { class: 'g' }, h('b', null, x.origine), x.perimee ? h('span', { class: 'tag warn', style: 'margin-left:6px' }, 'Périmée : le diagramme a changé') : null,
            h('div', { class: 'm' }, [x.commentaire, dateFr(x.cree_le), 'sur la version ' + x.base_version].filter(Boolean).join(' · ')), detail(x),
            h('div', { class: 'aactions', style: 'margin:6px 0 0' },
              h('button', { class: 'abtn principal', type: 'button', 'data-action': 'accepter', disabled: x.perimee, title: x.perimee ? 'Le diagramme a changé depuis : refusez et demandez une nouvelle proposition.' : null, onclick: () => agir(x, 'accepter') }, 'Accepter'),
              h('button', { class: 'abtn', type: 'button', 'data-action': 'refuser', onclick: () => agir(x, 'refuser') }, 'Refuser')))))) : h('p', { class: 'm', id: 'listePropositions' }, 'Aucune proposition en attente.'));
    });
    d.addEventListener('close', () => { if (change) location.reload(); });
  }

  // ---------- Assistant : une conversation qui agit sur Atlas ----------
  const ETOILE = '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z"/><path d="M19 15l.700 2 2 .700-2 .700-.700 2-.700-2-2-.700 2-.700z"/>';
  const UUID_PARTOUT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  function poserAssistant(u) {
    if (document.getElementById('aassistant')) return;
    const CLE = 'atlas.assistant.' + u.id;
    let fil = []; try { fil = JSON.parse(sessionStorage.getItem(CLE) || '[]'); } catch (x) {}
    const garder = () => { try { sessionStorage.setItem(CLE, JSON.stringify(fil.slice(-40))); } catch (x) {} };
    const journal = h('div', { class: 'as-fil', id: 'assistantFil', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation avec l’assistant', tabindex: 0 });
    const saisie = h('textarea', { id: 'assistantSaisie', rows: 2, maxLength: 4000, placeholder: 'Demandez : « crée un projet pour la paie », « ajoute un flux 443 du portail vers l’API »…', 'aria-label': 'Votre message à l’assistant' });
    const envoyer = h('button', { class: 'abtn principal', type: 'submit', id: 'assistantEnvoyer' }, 'Envoyer');
    // Un texte de l'assistant : tel quel, avec les liens du site rendus cliquables. Jamais de HTML venu du modèle.
    const avecLiens = t => { const o = [], re = /https?:\/\/[^\s)»"']+/g; let i = 0, m;
      while ((m = re.exec(t))) { if (m.index > i) o.push(t.slice(i, m.index)); const lien = m[0].replace(/[.,;:]+$/, ''); o.push(lien.startsWith(location.origin + '/') ? h('a', { href: lien }, 'Ouvrir') : lien); i = m.index + lien.length; }
      if (i < t.length) o.push(t.slice(i)); return o; };
    const bulle = (role, texte, joint) => { const b = h('div', { class: 'as-msg ' + (role === 'user' ? 'moi' : 'lui') }, h('span', { class: 'sr-only' }, role === 'user' ? 'Vous : ' : 'Assistant : '), ...(role === 'user' ? [texte] : avecLiens(texte)), joint ? h('span', { class: 'as-joint' }, '▣ Image jointe') : null); journal.appendChild(b); journal.scrollTop = journal.scrollHeight; return b; };
    // Image jointe : réduite et réencodée en JPEG dans le navigateur (1568 px au plus), ce qui retire aussi ses métadonnées.
    let image = null;
    const apercuImage = h('img', { alt: '' }), nomImage = h('span', null), blocImage = h('div', { class: 'as-pj', id: 'assistantImage', hidden: true }, apercuImage, nomImage, h('button', { class: 'abtn fantome', type: 'button', id: 'assistantRetirer', onclick: () => poserImage(null) }, 'Retirer'));
    function poserImage(i, nom) { image = i; blocImage.hidden = !i; if (i) { apercuImage.src = 'data:' + i.type + ';base64,' + i.donnees; nomImage.textContent = 'Image jointe : ' + nom; } else apercuImage.removeAttribute('src'); }
    async function joindre(f) {
      if (!f) return;
      try {
        if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) throw new Error('Choisissez une image PNG, JPEG, WebP ou GIF.');
        if (f.size > 25 * 1024 * 1024) throw new Error('Image trop lourde (25 Mo au plus).');
        const source = await createImageBitmap(f);
        let donnees = '';
        for (const [cote, qualite] of [[1568, 0.86], [1568, 0.7], [1200, 0.7], [1000, 0.55]]) {
          const k = Math.min(1, cote / Math.max(source.width, source.height)), toile = document.createElement('canvas'); toile.width = Math.max(1, Math.round(source.width * k)); toile.height = Math.max(1, Math.round(source.height * k));
          const g = toile.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, toile.width, toile.height); g.drawImage(source, 0, 0, toile.width, toile.height);
          donnees = toile.toDataURL('image/jpeg', qualite).split(',')[1] || '';
          if (donnees.length * 0.75 <= 1400 * 1024) break;
        }
        if (!donnees || donnees.length * 0.75 > 1536 * 1024) throw new Error('Image trop lourde, même réduite.');
        poserImage({ type: 'image/jpeg', donnees }, f.name || 'image collée'); saisie.focus();
      } catch (x) { poserImage(null); journal.appendChild(h('div', { class: 'as-action ko', role: 'alert' }, x && /Choisissez|trop lourde/.test(x.message) ? x.message : 'Cette image ne peut pas être lue.')); journal.scrollTop = journal.scrollHeight; }
    }
    const champImage = h('input', { type: 'file', id: 'assistantFichier', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true, onchange: ev => { const f = ev.target.files[0]; ev.target.value = ''; joindre(f); } });
    const boutonImage = h('button', { class: 'ibtn', type: 'button', id: 'assistantJoindre', 'aria-label': 'Joindre une image : photo de tableau blanc ou capture de schéma', title: 'Joindre une image : photo de tableau blanc ou capture de schéma', onclick: () => { if (!occupe) champImage.click(); } }, icone('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 4.500-4 3.500 3 2.500-2 3.500 3"/>'));
    const vide = () => journal.replaceChildren(h('p', { class: 'as-vide' }, 'Décrivez ce que vous voulez : un projet, un schéma à partir de vos flux, une retouche. Ou joignez la photo d’un tableau blanc : l’assistant en tire un schéma. L’assistant agit avec vos droits ; il ne peut rien supprimer et ne voit pas les projets TLP:RED. Relisez ce qu’il crée.'));
    const redessiner = () => { journal.replaceChildren(); if (!fil.length) return vide(); fil.forEach(m => bulle(m.role, m.texte, m.image)); };
    let occupe = false;
    async function parler(texte) {
      const jointe = image; if (jointe && !texte.trim()) texte = 'Dessine ce schéma dans Atlas.';
      if (occupe || !texte.trim()) return;
      occupe = true; envoyer.disabled = true; saisie.disabled = true; boutonImage.disabled = true; poserImage(null);
      if (!fil.length) journal.replaceChildren();
      fil.push({ role: 'user', texte: texte.trim(), ...(jointe ? { image: true } : {}) }); bulle('user', texte.trim(), !!jointe); garder();
      const etat = h('div', { class: 'as-etat', role: 'status' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), 'L’assistant réfléchit…'); journal.appendChild(etat); journal.scrollTop = journal.scrollHeight;
      const morceaux = []; let ecrit = false, erreur = '';
      const ctx = {}, hash = decodeURIComponent(location.hash.slice(1)), id = (UUID_PARTOUT.exec(hash) || [])[0];
      if (id) ctx[hash.startsWith('projet/') ? 'projet' : 'diagramme'] = id;
      const sur = (ev, d) => {
        if (ev === 'texte') { morceaux.push(d.texte); journal.insertBefore(h('div', { class: 'as-msg lui' }, h('span', { class: 'sr-only' }, 'Assistant : '), ...avecLiens(d.texte)), etat); }
        else if (ev === 'outil') etat.lastChild.textContent = d.titre + '…';
        else if (ev === 'resultat') { journal.insertBefore(h('div', { class: 'as-action' + (d.erreur ? ' ko' : '') }, d.erreur ? '✕ ' : '✓ ', (OUTIL_TITRES[d.nom] || d.nom) + (d.erreur ? ' : ' + (d.message || 'échec') : ''), d.lien ? h('a', { href: d.lien, style: 'margin-left:6px' }, 'Ouvrir') : null), etat); etat.lastChild.textContent = 'L’assistant réfléchit…'; }
        else if (ev === 'fin') { ecrit = !!d.ecrit; if (d.raison === 'refus') erreur = 'L’assistant n’a pas pu répondre à cette demande.'; else if (d.raison === 'tronque') erreur = 'La réponse a été coupée : demandez moins à la fois.'; else if (d.raison === 'limite') erreur = 'L’assistant s’est arrêté après beaucoup d’étapes. Dites-lui de continuer.'; }
        else if (ev === 'erreur') erreur = d.message;
        journal.scrollTop = journal.scrollHeight;
      };
      try {
        const r = await fetch('/api/assistant/messages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: fil.slice(-30).map((m, i, t) => ({ role: m.role, texte: m.texte + (m.image && i < t.length - 1 ? '\n\n[Une image était jointe à ce message. Elle n’est plus visible.]' : '') })), contexte: ctx, ...(jointe ? { image: jointe } : {}) }) });
        if (!r.ok) { let j = {}; try { j = await r.json(); } catch (x) {} erreur = j.erreur || 'L’assistant ne répond pas (' + r.status + ').'; }
        else { const lecteur = r.body.getReader(), dec = new TextDecoder(); let tampon = '';
          for (;;) { const { value, done } = await lecteur.read(); if (done) break; tampon += dec.decode(value, { stream: true }); let i;
            while ((i = tampon.indexOf('\n\n')) >= 0) { const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2); const ev = /^event: (.*)$/m.exec(bloc), da = /^data: (.*)$/m.exec(bloc); if (ev && da) { try { sur(ev[1], JSON.parse(da[1])); } catch (x) {} } } } }
      } catch (x) { erreur = 'Connexion interrompue. Réessayez.'; }
      etat.remove();
      if (morceaux.length) { fil.push({ role: 'assistant', texte: morceaux.join('\n\n') }); garder(); }
      else if (fil.length && fil[fil.length - 1].role === 'user' && erreur) { fil.pop(); garder(); }
      if (erreur) journal.appendChild(h('div', { class: 'as-action ko', role: 'alert' }, erreur));
      // L'assistant a écrit : ce qui est à l'écran peut être en retard.
      if (ecrit) journal.appendChild(h('div', { class: 'as-action' }, 'Des changements ont été enregistrés. ', h('button', { class: 'linkbtn', type: 'button', id: 'assistantRecharger', onclick: () => location.reload() }, 'Recharger la page')));
      journal.scrollTop = journal.scrollHeight;
      occupe = false; envoyer.disabled = false; saisie.disabled = false; boutonImage.disabled = false; saisie.focus();
    }
    const OUTIL_TITRES = { tableau_de_bord: 'Tableau de bord lu', creer_projet: 'Projet créé', creer_diagramme: 'Diagramme créé', enregistrer_diagramme: 'Diagramme enregistré', composer_diagramme: 'Diagramme composé', controler_diagramme: 'Contrôle', apercu_diagramme: 'Lisibilité vérifiée', lister_projets: 'Projets lus', lire_projet: 'Projet lu', lire_diagramme: 'Diagramme lu', lister_versions: 'Historique lu', lire_version: 'Version lue', comparer_versions: 'Versions comparées', rechercher: 'Recherche', regles_a_creer: 'Règles listées', analyser_diagramme: 'Sécurité analysée', deposer_journaux: 'Journaux comparés', lire_derive: 'Dérive lue', lister_commentaires: 'Commentaires lus', commenter: 'Commentaire ajouté', resoudre_commentaire: 'Commentaire résolu', renommer_projet: 'Projet modifié', renommer_diagramme: 'Diagramme renommé', dupliquer_diagramme: 'Diagramme dupliqué', restaurer_version: 'Version restaurée', ajouter_carte: 'Carte ajoutée', modifier_carte: 'Carte modifiée', ajouter_flux: 'Flux ajouté', modifier_flux: 'Flux modifié', modifier_fiche: 'Fiche modifiée', ajouter_ecart: 'Point ouvert ajouté', clore_ecart: 'Point ouvert mis à jour' };
    const panneau = h('section', { class: 'as-panneau', id: 'assistantPanneau', role: 'dialog', 'aria-label': 'Assistant', hidden: true },
      h('div', { class: 'as-tete' }, h('b', null, icone(ETOILE), 'Assistant'), h('span', { class: 'pousse' }),
        h('button', { class: 'abtn fantome', type: 'button', id: 'assistantNouveau', onclick: () => { if (occupe) return; fil = []; garder(); poserImage(null); vide(); saisie.focus(); } }, 'Nouvelle conversation'),
        h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Fermer l’assistant', onclick: () => ouvrir(false) }, icone(ICONES.croix))),
      journal,
      blocImage,
      h('form', { class: 'as-form', onsubmit: ev => { ev.preventDefault(); const t = saisie.value; saisie.value = ''; parler(t); } }, boutonImage, champImage, saisie, envoyer),
      h('p', { class: 'as-note' }, 'Vos messages, l’image jointe et le contenu lu par l’assistant partent chez le fournisseur du modèle choisi par l’administrateur.'));
    // Coller une capture dans la zone de saisie la joint.
    saisie.addEventListener('paste', ev => { const f = [...((ev.clipboardData && ev.clipboardData.files) || [])].find(x => /^image\//.test(x.type)); if (f) { ev.preventDefault(); joindre(f); } });
    saisie.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); panneau.querySelector('form').requestSubmit(); } });
    const bouton = h('button', { class: 'abtn as-bouton', type: 'button', id: 'btnAssistant', 'aria-expanded': 'false', 'aria-controls': 'assistantPanneau', onclick: () => ouvrir(panneau.hidden) }, icone(ETOILE), h('span', null, 'Assistant'));
    function ouvrir(oui) { panneau.hidden = !oui; bouton.setAttribute('aria-expanded', String(oui)); if (oui) { redessiner(); saisie.focus(); } else bouton.focus(); }
    panneau.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); ouvrir(false); } });
    document.body.appendChild(h('div', { id: 'aassistant' }, bouton, panneau));
  }
  // Réglages de l'assistant, côté administrateur : fournisseur, modèle, clé d'API (jamais relue), activation.
  function dialogueAssistant() {
    dialogue('Assistant', async (corps, rafraichir) => {
      const { reglages: r } = await api('GET', '/api/assistant/reglages');
      const ok = h('p', { class: 'aok', role: 'status', id: 'messageAssistant' });
      const fournisseur = h('select', { name: 'fournisseur', id: 'asFournisseur' }, r.fournisseurs.map(f => h('option', { value: f.id, selected: f.id === r.fournisseur }, f.nom)));
      const modele = h('input', { name: 'modele', id: 'asModele', value: r.modele, maxLength: 120, required: true, autocomplete: 'off', placeholder: 'Nom exact du modèle' });
      const adresse = h('input', { name: 'adresse', id: 'asAdresse', type: 'url', value: r.adresse, placeholder: 'https://exemple.org/v1', autocomplete: 'off' });
      const ligneAdresse = h('label', null, 'Adresse du service', adresse);
      if (r.adresseImposee) { adresse.disabled = true; adresse.title = 'Adresse fixée par la configuration du serveur.'; }
      const ajuster = () => { const f = r.fournisseurs.find(x => x.id === fournisseur.value); ligneAdresse.hidden = fournisseur.value !== 'compatible'; adresse.required = fournisseur.value === 'compatible' && !r.adresseImposee; if (f && f.modele && !modele.value) modele.value = f.modele; };
      fournisseur.addEventListener('change', () => { modele.value = ''; ajuster(); });
      ajuster();
      const etatCle = r.cle.source === 'environnement' ? 'Une clé est fournie par la configuration du serveur (…' + r.cle.fin + '). Elle prime sur ce champ.' : r.cle.presente ? 'Une clé est enregistrée (…' + r.cle.fin + '). Laissez vide pour la garder.' : 'Aucune clé enregistrée.';
      corps.replaceChildren(
        h('p', { class: 'm' }, 'L’assistant converse avec les personnes connectées et agit sur Atlas avec leurs droits, dans les mêmes limites qu’un agent : rien ne se supprime, les projets TLP:RED lui sont fermés. Les messages et les contenus qu’il lit partent chez le fournisseur choisi.'),
        formulaire([
          h('label', null, 'Fournisseur', fournisseur),
          h('label', null, 'Modèle', modele),
          ligneAdresse,
          h('label', null, 'Clé d’API', h('input', { name: 'cle', id: 'asCle', type: 'password', autocomplete: 'off', maxLength: 400, disabled: !r.chiffrement, placeholder: r.chiffrement ? 'Collez la clé : elle ne sera plus affichée' : 'Indisponible : voir ci-dessous' })),
          h('p', { class: 'm', id: 'asEtatCle' }, etatCle + (r.chiffrement ? '' : ' Pour enregistrer une clé ici, le serveur doit avoir ATLAS_CLE_SECRETS ; sinon donnez-la par ATLAS_ASSISTANT_CLE_API.')),
          h('label', { style: 'display:flex;align-items:center;gap:8px' }, h('input', { type: 'checkbox', name: 'actif', id: 'asActif', checked: r.actif }), 'Activer l’assistant pour tout le monde'),
        ], 'Enregistrer', async v => { const s2 = await api('PUT', '/api/assistant/reglages', { fournisseur: v.fournisseur, modele: v.modele, adresse: v.adresse || '', actif: v.actif === 'on', cle: v.cle || '' }); await rafraichir(); const o = document.getElementById('messageAssistant'); if (o) o.textContent = s2.reglages.pret ? 'Enregistré. L’assistant est actif : rechargez la page pour le voir.' : s2.reglages.actif ? 'Enregistré, mais il manque une clé ou un modèle : l’assistant reste éteint.' : 'Enregistré. L’assistant est éteint.'; }), ok,
        r.cle.source === 'base' ? h('div', { class: 'aactions' }, h('button', { class: 'abtn danger', type: 'button', id: 'asRetirerCle', onclick: async () => { if (!confirm('Retirer la clé enregistrée ? L’assistant s’arrêtera.')) return; await api('PUT', '/api/assistant/reglages', { fournisseur: r.fournisseur, modele: r.modele, adresse: r.adresse, actif: r.actif, retirerCle: true }); await rafraichir(); } }, 'Retirer la clé')) : null);
    });
  }

  // ---------- Support et avis : un bouton en bas de chaque écran ----------
  const BULLE = '<path d="M5 5h14v10H10l-4 4v-4H5z"/>';
  function poserSupport(u, support) {
    if (document.getElementById('asupport')) return;
    brancherMenus();
    const wa = support && support.whatsapp;
    const boite = h('details', { class: 'menu asupport', id: 'asupport' },
      h('summary', { class: 'abtn', id: 'btnSupport', 'aria-label': 'Aide, support et avis' }, icone(BULLE), h('span', null, 'Aide et avis')),
      h('div', { class: 'menulist' },
        wa ? h('a', { class: 'abtn', id: 'lienWhatsapp', href: 'https://wa.me/' + wa + '?text=' + encodeURIComponent('Bonjour, j’ai une question sur Atlas.'), target: '_blank', rel: 'noopener noreferrer' }, icone('<path d="M4 20l1.300-4A8 8 0 1 1 8 18.700z"/><path d="M9 9.500c0 3 2.500 5.500 5.500 5.500l1-1.500-2-1-1 .800a4 4 0 0 1-1.800-1.800l.800-1-1-2z"/>'), 'Écrire au support (WhatsApp)') : null,
        h('button', { class: 'abtn', type: 'button', id: 'btnDonnerAvis', onclick: ev => { ev.target.closest('details').open = false; dialogueAvis(); } }, icone(BULLE), 'Donner un avis'),
        h('a', { class: 'abtn', href: '#aide', onclick: ev => { ev.target.closest('details').open = false; } }, icone('<circle cx="12" cy="12" r="8.500"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 1-1 1.700M12 16.500h.01"/>'), 'Lire le guide'),
        h('span', { class: 'sep' }), h('div', { class: 'menuinfo', id: 'signatureMenu' }, signature())));
    // Dans l'éditeur, le moteur gère ses propres menus : celui-ci se ferme seul au clic ailleurs et à Échap.
    document.addEventListener('click', ev => { if (boite.open && !boite.contains(ev.target)) boite.open = false; });
    boite.addEventListener('keydown', ev => { if (ev.key === 'Escape' && boite.open) { ev.stopPropagation(); boite.open = false; boite.querySelector('summary').focus(); } });
    document.body.appendChild(boite);
  }
  function dialogueAvis() {
    dialogue('Donner un avis', async corps => {
      const ok = h('p', { class: 'aok', role: 'status', id: 'messageAvis' });
      corps.replaceChildren(
        h('p', { class: 'm' }, 'Un problème, une idée, une gêne : dites-le en quelques phrases. Votre avis est lu par l’équipe d’Atlas. N’y mettez ni mot de passe ni donnée sensible.'),
        formulaire([
          h('label', null, 'C’est', h('select', { name: 'genre', id: 'avisGenre' }, [['probleme', 'Un problème'], ['idee', 'Une idée'], ['autre', 'Autre chose']].map(([v, l]) => h('option', { value: v }, l)))),
          h('label', null, 'Votre avis', h('textarea', { name: 'texte', id: 'avisTexte', required: true, minLength: 5, maxLength: 2000, rows: 6, placeholder: 'Ce que vous faisiez, ce que vous attendiez, ce qui s’est passé.' })),
        ], 'Envoyer', async v => {
          await api('POST', '/api/avis', { genre: v.genre, texte: v.texte, page: location.hash.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'ID').slice(0, 200) });
          const t = document.getElementById('avisTexte'); if (t) t.value = ''; const o = document.getElementById('messageAvis'); if (o) o.textContent = 'Merci. Votre avis est enregistré.';
        }), ok);
    });
  }
  // Avis reçus, côté administrateur : les non traités d'abord ; chacun se marque traité avec une note.
  function dialogueAvisRecus() {
    const GENRES = { probleme: 'Problème', idee: 'Idée', autre: 'Autre' };
    dialogue('Avis reçus', async (corps, rafraichir) => {
      const { avis, ouverts } = await api('GET', '/api/avis?etat=tous');
      const ligne = a => {
        const note = h('input', { type: 'text', maxLength: 600, value: a.note || '', placeholder: 'Ce qui a été fait', 'aria-label': 'Note sur cet avis' });
        return h('div', { class: 'aligne', 'data-avis': a.id, style: 'align-items:flex-start' },
          h('div', { class: 'g' }, h('span', { class: 'tag' + (a.genre === 'probleme' ? ' warn' : a.genre === 'idee' ? ' pri' : '') }, GENRES[a.genre]), a.traite_le ? h('span', { class: 'tag ok', style: 'margin-left:6px' }, 'Traité') : null,
            h('p', { style: 'margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere' }, a.texte),
            h('div', { class: 'm' }, [a.auteur || 'compte supprimé', dateFr(a.cree_le), a.page ? 'depuis ' + a.page : '', a.version_site ? 'Atlas ' + a.version_site : ''].filter(Boolean).join(' · ')),
            h('div', { class: 'rang', style: 'margin-top:8px' }, note,
              h('button', { class: 'abtn', type: 'button', 'data-action': 'traiter', onclick: async () => { try { await api('PATCH', '/api/avis/' + a.id, { traite: !a.traite_le, note: note.value }); await rafraichir(); } catch (x) { alert('Avis non modifié.\n' + x.message); } } }, a.traite_le ? 'Rouvrir' : 'Marquer traité'))));
      };
      corps.replaceChildren(h('h3', null, ouverts + ' avis à traiter' + (avis.length > ouverts ? ' · ' + (avis.length - ouverts) + ' déjà traité' + (avis.length - ouverts > 1 ? 's' : '') : '')),
        avis.length ? h('div', { id: 'listeAvis' }, [...avis].sort((x, y) => (!!x.traite_le - !!y.traite_le)).map(ligne)) : h('p', { class: 'm', id: 'listeAvis' }, 'Aucun avis pour l’instant.'));
    });
  }

  // ---------- Connecteur : une application demande l'accès au compte (OAuth) ----------
  async function ecranAutoriser(u, params) {
    barreUtilisateur(u);
    const q = {}; for (const k of ['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'response_type', 'state', 'scope']) if (params.has(k)) q[k] = params.get(k);
    let d;
    try { d = await api('GET', '/api/oauth/demande?' + new URLSearchParams(q)); }
    catch (x) {
      if (x.statut === 401 || (x.details && x.details.a2f)) return location.reload();
      const e = ecran(h('div', { class: 'agents', style: 'max-width:560px;margin:0 auto' }, h('section', { class: 'acarte', role: 'alert' }, h('h1', { style: 'font:700 22px var(--f-title);margin:0' }, 'Demande d’accès refusée'), h('p', { class: 'm' }, x.message), h('p', { class: 'm' }, 'Rien n’a été accordé. Relancez la connexion depuis l’application.'), h('div', { class: 'aactions', style: 'margin:0' }, h('a', { class: 'abtn', href: '/' }, 'Aller à mes projets')))));
      e.className = 'aecran'; return;
    }
    const { projets } = await api('GET', '/api/projets');
    const droit = (v, titre, aide, coche) => h('label', { class: 'oa-choix' }, h('input', { type: 'radio', name: 'oa-droit', value: v, checked: coche }), h('span', null, h('b', null, titre), h('small', null, aide)));
    const portee = h('select', { id: 'oa-portee' }, [h('option', { value: '' }, 'Tous mes projets'), ...projets.map(p => h('option', { value: p.id }, 'Projet « ' + p.nom + ' »'))]);
    const erreur = h('p', { class: 'aerr', role: 'alert', hidden: true });
    const repondre = accord => async ev => {
      const boutons = ev.currentTarget.parentNode.querySelectorAll('button'); boutons.forEach(b => { b.disabled = true; });
      try {
        const r = await api('POST', '/api/oauth/autoriser', Object.assign({}, q, { accord, ecriture: document.querySelector('input[name=oa-droit]:checked').value === 'ecriture', proposition: document.querySelector('input[name=oa-droit]:checked').value === 'proposition', projetId: portee.value || null, tlpRouge: document.getElementById('oa-rouge').checked }));
        location.assign(r.redirection);
      } catch (x) { erreur.textContent = x.message; erreur.hidden = false; boutons.forEach(b => { b.disabled = false; }); }
    };
    const e = ecran(h('div', { class: 'agents', id: 'ecranAutoriser', style: 'max-width:560px;margin:0 auto' },
      h('section', { class: 'acarte', 'aria-labelledby': 'oa-titre' },
        h('h1', { id: 'oa-titre', style: 'font:700 22px/1.25 var(--f-title);margin:0' }, '« ' + d.application + ' » demande l’accès à votre compte Atlas'),
        h('p', { class: 'm' }, 'Ce nom est celui que l’application se donne : Atlas ne le vérifie pas. Après votre réponse, vous serez renvoyé vers ', h('b', { id: 'oa-retour' }, d.retour), '. N’accordez l’accès que si vous venez de lancer cette connexion vous-même.'),
        h('fieldset', { class: 'oa-droits' }, h('legend', null, 'Ce que l’application pourra faire'),
          droit('lecture', 'Lecture seule', 'Lire vos projets et vos diagrammes.', !d.ecritureDemandee),
          droit('proposition', 'Propositions seulement', 'Proposer des modifications de vos diagrammes. Rien ne change sans votre accord.', false),
          droit('ecriture', 'Lecture et écriture', 'Créer des projets et des diagrammes, enregistrer de nouvelles versions.', !!d.ecritureDemandee)),
        h('label', { class: 'oa-portee', for: 'oa-portee' }, 'Portée', portee),
        h('label', { class: 'oa-choix', style: 'align-items:center' }, h('input', { type: 'checkbox', id: 'oa-rouge' }), h('span', null, h('b', null, 'Inclure mes projets TLP:RED'), h('small', null, 'Décoché : l’application ne les voit pas, comme s’ils n’existaient pas.'))),
        h('ul', { class: 'm', style: 'padding-left:18px' },
          h('li', null, 'Elle agit en votre nom, avec vos droits, jamais plus.'),
          h('li', null, 'Elle ne peut rien supprimer. Elle ne touche ni aux membres, ni aux liens de partage, ni aux comptes.'),
          h('li', null, 'Vous coupez cet accès quand vous voulez, sur la page « Agents ».')),
        erreur,
        h('div', { class: 'aactions', style: 'margin:0' },
          h('button', { class: 'abtn principal', type: 'button', id: 'btnAutoriser', onclick: repondre(true) }, 'Autoriser'),
          h('button', { class: 'abtn', type: 'button', id: 'btnRefuser', onclick: repondre(false) }, 'Refuser')))));
    e.className = 'aecran';
  }

  // Tableau de bord : tous les projets, diagramme par diagramme. Les plus urgents d'abord.
  async function ecranTableau(u, jours) {
    barreUtilisateur(u, h('a', { class: 'abtn', href: '#projets' }, '← Projets'));
    const r = await api('GET', '/api/tableau-de-bord' + (jours ? '?jours=' + jours : ''));
    const poids = x => (x.derives || (x.derive && x.derive.etat === 'derive' ? 1 : 0)) * 8 + (x.exposees != null ? x.exposees : x.exposition.exposees) * 3 + x.a_revoir + x.commentaires * 2 + x.points * 2;
    const T = r.totaux, chiffre = (n, libelle, id) => h('div', { class: 'tdb-chiffre', id }, h('b', null, String(n)), h('span', null, libelle));
    const derive = d => !d.derive ? h('span', { class: 'tag' }, 'aucun dépôt')
      : h('span', { class: 'tag ' + (d.derive.etat === 'derive' ? 'warn' : 'ok'), title: 'Dernier dépôt le ' + dateFr(d.derive.le) }, d.derive.etat === 'derive' ? '⚠ dérive' : '✓ conforme');
    const expo = d => d.exposition.carte ? h('span', null, h('span', { class: 'tag' + (d.exposition.max >= 50 ? ' warn' : '') }, d.exposition.niveau + ' · ' + d.exposition.max),
      h('span', { class: 'm' }, h('span', { class: 'notranslate' }, d.exposition.carte.nom), d.exposition.exposees ? ' · ' + d.exposition.exposees + ' exposée(s)' : '')) : '—';
    const nombre = n => h('td', { class: 'num' }, n ? String(n) : '—');
    const tableau = p => h('div', { class: 'tdb-table' }, h('table', { 'data-projet': p.id },
      h('caption', null, h('span', { class: 'notranslate' }, p.nom), p.diffusion ? h('span', { class: 'tag', style: 'margin-left:8px' }, p.diffusion) : null),
      h('thead', null, h('tr', null, ['Diagramme', 'Dérive', 'Flux à revoir', 'Commentaires', 'Exposition', 'Points ouverts'].map((t, i) => h('th', { scope: 'col', class: i && i !== 1 && i !== 4 ? 'num' : null }, t)))),
      h('tbody', null, p.diagrammes.length ? p.diagrammes.slice().sort((a, b) => poids(b) - poids(a)).map(d => h('tr', null,
        h('th', { scope: 'row' }, h('a', { href: '#' + d.id, class: 'notranslate' }, d.nom), h('span', { class: 'm' }, 'Modifié le ' + jourFr(d.maj_le))),
        h('td', null, derive(d)), nombre(d.a_revoir), nombre(d.commentaires), h('td', null, expo(d)), nombre(d.points)))
        : h('tr', null, h('td', { colspan: 6, class: 'm' }, 'Aucun diagramme dans ce projet.')))));
    const choixJours = h('select', { id: 'tdbJours', 'aria-label': 'Âge maximal d’une revue de flux', onchange: ev => ecranTableau(u, ev.target.value) },
      [[90, 'Revue de moins de 90 jours'], [180, 'Revue de moins de 180 jours'], [365, 'Revue de moins d’un an']].map(([v, l]) => h('option', { value: v, selected: v === r.jours }, l)));
    const projets = r.projets.slice().sort((a, b) => poids(b) - poids(a));
    const e = ecran(h('div', { class: 'agents', id: 'ecranTableau' },
      h('div', null, h('h1', null, 'Tableau de bord'), h('p', { class: 'sous', style: 'margin:0' }, 'Ce qui demande votre attention, dans tous vos projets. Les plus urgents d’abord.')),
      h('div', { class: 'tdb-chiffres', role: 'list', 'aria-label': 'Totaux' }, [
        chiffre(T.projets, T.projets > 1 ? 'projets' : 'projet', 'tdbProjets'), chiffre(T.derives, 'diagramme(s) en dérive', 'tdbDerives'),
        chiffre(T.a_revoir, 'flux à revoir', 'tdbRevoir'), chiffre(T.commentaires, 'commentaire(s) ouvert(s)', 'tdbCommentaires'),
        chiffre(T.exposees, 'carte(s) exposée(s)', 'tdbExposees'), chiffre(T.points, 'point(s) ouvert(s)', 'tdbPoints')].map(x => (x.setAttribute('role', 'listitem'), x))),
      h('div', { class: 'aactions', style: 'margin:0' }, choixJours, h('span', { class: 'm' }, 'Une carte est exposée à partir d’un score de 50. La dérive vient du dernier dépôt de journaux.')),
      projets.length ? projets.map(tableau) : h('p', { class: 'm' }, 'Aucun projet pour l’instant.')));
    return e;
  }

  async function ecranAgents(u) {
    barreUtilisateur(u, h('a', { class: 'abtn', href: '#projets' }, '← Projets'));
    const site = location.origin, texte = promptAgent(site);
    const [{ jetons }, { projets }] = await Promise.all([api('GET', '/api/jetons'), api('GET', '/api/projets')]);
    const copier = (valeur, bouton, fait) => async () => { try { await navigator.clipboard.writeText(valeur); bouton.textContent = fait; } catch (x) { bouton.textContent = 'Copie impossible : sélectionnez le texte'; } };
    const btnPrompt = h('button', { class: 'abtn principal', type: 'button', id: 'btnCopierPrompt' }, 'Copier le prompt');
    btnPrompt.addEventListener('click', copier(texte, btnPrompt, 'Prompt copié'));
    const nouveau = h('div', { id: 'nouveauJeton', role: 'status' });
    const ligne = j => h('div', { class: 'aligne', 'data-jeton': j.nom },
      h('div', { class: 'g' }, h('b', null, j.nom), h('span', { class: 'tag' + (j.ecriture && !j.proposition ? ' warn' : ''), style: 'margin-left:6px' }, j.proposition ? 'Propositions seulement' : j.ecriture ? 'Lecture et écriture' : 'Lecture seule'), j.connecteur ? h('span', { class: 'tag pri', style: 'margin-left:6px' }, 'Connecteur') : null, j.tlp_rouge ? h('span', { class: 'tag warn', style: 'margin-left:6px' }, 'Voit le TLP:RED') : null,
        h('div', { class: 'm' }, [j.connecteur ? 'accès accordé à une application' : j.debut + '…', j.projet_nom ? 'projet « ' + j.projet_nom + ' »' : 'tous mes projets', j.expire ? 'expiré le ' + jourFr(j.expire_le) : 'valide jusqu’au ' + jourFr(j.expire_le), j.dernier_usage_le ? 'dernier usage le ' + dateFr(j.dernier_usage_le) : 'jamais utilisé'].join(' · '))),
      h('button', { class: 'abtn', type: 'button', onclick: async () => { if (!confirm('Révoquer le jeton « ' + j.nom + ' » ?\nL’agent qui s’en sert sera refusé tout de suite.')) return; await api('DELETE', '/api/jetons/' + j.id); ecranAgents(u); } }, 'Révoquer'));
    const choix = (libelle, nom, options) => h('label', null, libelle, h('select', { name: nom }, options.map(([v, l, d]) => h('option', { value: v, selected: !!d }, l))));
    const creation = formulaire([
      champ('Nom du jeton', 'nom', { maxLength: 80, placeholder: 'Ex. Claude sur mon poste' }),
      choix('Droits', 'ecriture', [['', 'Lecture seule', true], ['p', 'Propositions seulement (ses modifications attendent votre accord)'], ['1', 'Lecture et écriture']]),
      choix('Projets TLP:RED', 'tlpRouge', [['', 'Exclus (conseillé)', true], ['1', 'Inclus']]),
      choix('Portée', 'projetId', [['', 'Tous mes projets', true], ...projets.map(p => [p.id, 'Projet « ' + p.nom + ' »'])]),
      choix('Durée', 'jours', [['7', '7 jours'], ['30', '30 jours', true], ['90', '90 jours'], ['365', '1 an']]),
    ], 'Créer le jeton', async v => {
      const r = await api('POST', '/api/jetons', { nom: v.nom, ecriture: v.ecriture === '1', proposition: v.ecriture === 'p', projetId: v.projetId || null, jours: +v.jours, tlpRouge: v.tlpRouge === '1' });
      await ecranAgents(u);
      const code = h('code', { id: 'secretJeton' }, r.secret), b = h('button', { class: 'abtn', type: 'button' }, 'Copier le jeton');
      b.addEventListener('click', copier(r.secret, b, 'Jeton copié'));
      $('nouveauJeton').replaceChildren(h('div', { class: 'secret' }, h('b', null, 'Jeton « ' + r.jeton.nom + ' » créé. Copiez-le maintenant : il ne sera plus jamais affiché.'), code,
        h('div', { class: 'aactions', style: 'margin:0' }, b), h('span', { class: 'm' }, 'Donnez-le à votre agent dans la variable d’environnement ATLAS_JETON, jamais dans le prompt ni dans un fichier versionné.')));
    });
    const adresseMcp = site + '/mcp', btnMcp = h('button', { class: 'abtn', type: 'button', id: 'btnCopierMcp' }, 'Copier l’adresse');
    btnMcp.addEventListener('click', copier(adresseMcp, btnMcp, 'Adresse copiée'));
    const e = ecran(h('div', { class: 'agents' },
      h('div', null, h('h1', null, 'Agents'), h('p', { class: 'sous', style: 'margin:0' }, 'Laissez un agent, Claude ou un autre, lire, créer et modifier vos diagrammes à votre place.')),
      h('section', { class: 'acarte', 'aria-labelledby': 'agTitre1' }, h('h2', { id: 'agTitre1' }, '1. Créez un jeton d’accès'),
        h('p', { class: 'm' }, 'Le jeton remplace votre mot de passe et votre code à 6 chiffres pour l’agent. Il porte vos droits, jamais plus. Choisissez le strict nécessaire : lecture seule si l’agent ne fait que consulter, un seul projet si possible.'),
        creation, nouveau,
        jetons.length ? h('div', { id: 'listeJetons' }, jetons.map(ligne)) : h('p', { class: 'm', id: 'listeJetons' }, 'Aucun jeton pour l’instant.')),
      h('section', { class: 'acarte', 'aria-labelledby': 'agTitre2' }, h('h2', { id: 'agTitre2' }, '2. Donnez ce prompt à votre agent'),
        h('p', { class: 'm' }, 'Il ne contient aucun secret. Collez-le au début de votre demande, ou dans les instructions permanentes de l’agent.'),
        h('pre', { id: 'promptAgent', tabindex: 0, 'aria-label': 'Prompt à copier' }, texte),
        h('div', { class: 'aactions', style: 'margin:0' }, btnPrompt, h('a', { class: 'abtn', href: '/agents.md', target: '_blank', rel: 'noopener' }, 'Lire le guide des agents'))),
      h('section', { class: 'acarte', 'aria-labelledby': 'agTitreMcp' }, h('h2', { id: 'agTitreMcp' }, 'Ou branchez Atlas comme connecteur (MCP)'),
        h('p', { class: 'm' }, 'Dans Claude ou une autre application compatible MCP, ajoutez un connecteur personnalisé avec cette adresse. Atlas vous demandera alors votre accord : pas de jeton à copier.'),
        h('pre', { id: 'adresseMcp', tabindex: 0, 'aria-label': 'Adresse du connecteur' }, adresseMcp),
        h('div', { class: 'aactions', style: 'margin:0' }, btnMcp),
        h('p', { class: 'm' }, 'Une application sans écran d’accord peut aussi envoyer un jeton d’accès dans l’en-tête « Authorization: Bearer ». Les accès accordés apparaissent dans la liste des jetons, marqués « Connecteur ».')),
      h('section', { class: 'acarte', 'aria-labelledby': 'agTitre3' }, h('h2', { id: 'agTitre3' }, 'Ce qu’un agent peut faire, et ne peut pas faire'),
        h('ul', null,
          h('li', null, 'Lire vos projets et vos diagrammes, dans la portée du jeton.'),
          h('li', null, 'Lire le guide des agents : il n’est servi qu’avec un jeton, ou à une personne connectée.'),
          h('li', null, 'Composer un diagramme à partir d’une liste de flux, de Mermaid, de draw.io, de Docker Compose, de Kubernetes, de Nmap ou de Terraform : Atlas fait la mise en page.'),
          h('li', null, 'Créer un projet ou un diagramme, modifier ou renommer un diagramme, renommer un projet : seulement avec un jeton en écriture.'),
          h('li', null, 'Chaque modification crée une version marquée « agent » dans l’historique : vous pouvez toujours revenir en arrière.'),
          h('li', null, 'Il ne peut rien supprimer. Il ne touche ni aux membres, ni aux liens de partage, ni aux comptes, ni aux jetons.'),
          h('li', null, 'Vous révoquez un jeton d’un clic. Il expire de toute façon à la date choisie.')))));
    e.className = 'aecran';
  }

  function barreUtilisateur(u, ...avant) {
    brancherMenus(); appliquerTheme(true);
    const rejouer = () => window.dispatchEvent(new Event('atlas:theme'));
    poserBarre(...avant, h('span', { class: 'pousse' }),
      u.admin ? h('button', { class: 'abtn fantome', type: 'button', id: 'btnComptes', 'aria-label': 'Comptes', onclick: () => dialogueComptes() }, icone(ICONES.comptes), h('span', { class: 'txtc' }, 'Comptes')) : null,
      h('a', { class: 'abtn fantome', href: '#agents', id: 'lienAgents', 'aria-label': 'Agents' }, icone(ICONES.agent), h('span', { class: 'txtc' }, 'Agents')),
      menuAccueil(u, rejouer));
    barre.style.containerType = 'inline-size';
  }
  const boutonFichier = (libelle, traiter, classe, contenu) => {
    const entree = h('input', { type: 'file', accept: '.xlsx,.csv,.json,.drawio,.xml,.mmd,.mermaid,.md,.yml,.yaml,.tf,.tfstate,.nmap,.gnmap', hidden: true, onchange: async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (f) try { await traiter(f); } catch (x) { alert('Import impossible.\n' + x.message); } } });
    return h('span', { style: 'display:contents' }, entree, h('button', { class: classe || 'abtn', type: 'button', onclick: () => entree.click() }, ...(contenu || [libelle])));
  };
  // Un dossier entier : un dépôt de code. Les fichiers sont lus dans le navigateur ; seul le schéma obtenu est enregistré.
  const boutonDossier = (traiter, classe, contenu) => {
    const entree = h('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true, onchange: async ev => { const L = [...ev.target.files]; ev.target.value = ''; if (L.length) try { await traiter(L); } catch (x) { alert('Import impossible.\n' + x.message); } } });
    return h('span', { style: 'display:contents' }, entree, h('button', { class: classe || 'abtn', type: 'button', onclick: () => entree.click() }, ...contenu));
  };
  async function deposerDiagramme(projetId, projet, rapport, avertissements) {
    const r = await api('POST', `/api/projets/${projetId}/diagrammes`, { nom: projet.nom || 'Diagramme', contenu: projet, commentaire: 'Import' });
    try { sessionStorage.setItem('atlas.rapport', JSON.stringify({ slug: r.diagramme.id, nom: r.diagramme.nom, rapport, av: avertissements, fin: 'Diagramme enregistré dans le projet.' })); } catch (x) {}
    aller(r.diagramme.id);
  }

  // Les trois repères ne sont montrés qu'une fois, au premier schéma créé.
  const reperesVus = () => { try { return localStorage.getItem('atlas.reperes') === 'vus'; } catch (x) { return true; } };
  const demanderReperes = () => { if (!reperesVus()) try { sessionStorage.setItem('atlas.reperes', '1'); } catch (x) {} };

  // Aperçu d'import : Atlas montre ce qu'il a compris avant de créer quoi que ce soit.
  // cible : { projetId } pour ajouter un diagramme à un projet ; sans cible, un projet est créé.
  function apercuImport(lu, nomFichier, cible) {
    const ajout = !!(cible && cible.projetId);
    const corps = h('div', { class: 'corps' });
    const d = h('dialog', { class: 'adlg', id: 'dlgApercu', 'aria-labelledby': 'ap-t' },
      h('div', { class: 'tete' }, h('h2', { id: 'ap-t' }, 'Aperçu de l’import'), h('button', { class: 'abtn', type: 'button', onclick: () => d.close() }, 'Fermer')), corps);
    d.addEventListener('close', () => d.remove());
    const pluriel = (n, mot) => mot + (n > 1 ? 's' : '');
    const coche = '<path d="m5 12.5 4.5 4.5L19 7.500"/>', point = '<circle cx="12" cy="12" r="8.500"/><path d="M12 8v5M12 16h.01"/>', tiret = '<path d="M6 12h12"/>';
    function dessiner() {
      const { projet, rapport, avertissements } = lu, r = rapport;
      const notes = [];
      if (r) {
        if (r.sansPort && r.sansPort.length) notes.push((r.sansPort.length > 1 ? 'Lignes ' : 'Ligne ') + r.sansPort.slice(0, 8).join(', ') + (r.sansPort.length > 8 ? '…' : '') + ' : port vide. ' + (r.sansPort.length > 1 ? 'Ces flux seront créés' : 'Le flux sera créé') + ' sans port.');
        (r.fusions || []).slice(0, 6).forEach(e => notes.push(e.map(x => '« ' + x + ' »').join(' et ') + ' : une seule carte.'));
        (r.notes || []).forEach(n => notes.push(n));
      }
      (avertissements || []).slice(0, 6).forEach(a => notes.push(a));
      const compteurs = r ? [[r.flux, 'flux'], [r.noeuds, pluriel(r.noeuds, 'carte')], [r.couches, pluriel(r.couches, 'couche')]]
        : [[(projet.E || []).length, pluriel((projet.E || []).length, 'lien')], [(projet.N || []).length, pluriel((projet.N || []).length, 'carte')], [Object.keys(projet.TIER || {}).length, pluriel(Object.keys(projet.TIER || {}).length, 'couche')]];
      const changer = h('input', { type: 'file', accept: '.xlsx,.csv,.json,.drawio,.xml,.mmd,.mermaid,.md,.yml,.yaml,.tf,.tfstate,.nmap,.gnmap', hidden: true, onchange: async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { lu = await window.AtlasImport.fichierVersProjet(f); nomFichier = f.name; dessiner(); } catch (x) { err.textContent = 'Import impossible. ' + x.message; } } });
      const nom = h('input', { id: 'ap-nom', name: 'nom', required: true, maxLength: 120, autocomplete: 'off', value: projet.nom || nomFichier || '' });
      const err = h('div', { class: 'aerr', role: 'alert' });
      const creer = h('button', { class: 'abtn principal', type: 'submit', id: 'btnCreerImport' }, ajout ? 'Ajouter au projet' : 'Créer le projet');
      corps.replaceChildren(...[
        h('div', { class: 'apfichier' }, icone(ICONES.import), h('b', { id: 'ap-fichier' }, nomFichier || 'Fichier importé'), changer, h('button', { class: 'abtn', type: 'button', onclick: () => changer.click() }, 'Changer')),
        h('ul', { class: 'apcompte', id: 'ap-compte', 'aria-label': 'Ce que le fichier contient' },
          compteurs.map(([n, mot]) => h('li', null, h('b', null, String(n)), h('span', null, mot))),
          h('li', { class: notes.length ? 'alerte' : null }, h('b', null, String(notes.length)), h('span', null, 'à vérifier'))),
        r && r.origine ? h('p', { class: 'm', id: 'ap-origine' }, 'Dessin ' + r.origine + ' : chaque forme reliée devient une carte, chaque trait un lien, chaque groupe une couche.') : null,
        r && r.colonnes ? [h('h3', null, 'Colonnes reconnues'), h('ul', { class: 'appuces', id: 'ap-colonnes' },
          r.colonnes.map(c => h('li', { title: 'Lue comme : ' + c.role }, icone(coche), c.titre, norm(c.titre) === norm(c.role) ? null : h('span', { class: 'm' }, '→ ' + c.role))),
          (r.ignorees || []).map(t => h('li', { class: 'non' }, icone(tiret), '« ' + t + ' » : non lue')))] : null,
        h('h3', null, 'À vérifier'),
        notes.length ? h('ul', { class: 'apnotes', id: 'ap-notes' }, notes.map(n => h('li', null, icone(point), h('span', null, n)))) : h('p', { class: 'm', id: 'ap-notes' }, 'Rien à signaler.'),
        h('form', { onsubmit: async ev => { ev.preventDefault(); err.textContent = ''; creer.disabled = true;
          try {
            projet.nom = nom.value.trim() || projet.nom;
            const id = ajout ? cible.projetId : (await api('POST', '/api/projets', { nom: projet.nom })).projet.id;
            if (!ajout) demanderReperes();
            d.close(); await deposerDiagramme(id, projet, rapport, avertissements);
          } catch (x) { err.textContent = x.message; creer.disabled = false; } } },
          h('h3', null, h('label', { for: 'ap-nom' }, ajout ? 'Nom du diagramme' : 'Nom du projet')), nom, err,
          h('div', { class: 'appied' }, h('button', { class: 'abtn', type: 'button', onclick: () => d.close() }, 'Annuler'), creer))].flat().filter(Boolean));
      creer.focus();
    }
    document.body.appendChild(d); d.showModal(); dessiner();
    return d;
  }
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const importerAvecApercu = cible => async f => apercuImport(await window.AtlasImport.fichierVersProjet(f), Array.isArray(f) ? window.AtlasImport.nomDossier(f) : f.name, cible);

  // Démonstration : un projet fictif (boutique en ligne) créé dans le compte, pour explorer sans fichier.
  async function creerDemonstration() {
    if (!DEMO) throw new Error('La démonstration n’est pas disponible.');
    const contenu = JSON.parse(DEMO);
    const r = await api('POST', '/api/projets', { nom: 'Démonstration', description: 'Boutique en ligne fictive, pour découvrir Atlas.' });
    demanderReperes();
    const g = await api('POST', `/api/projets/${r.projet.id}/diagrammes`, { nom: contenu.nom || 'Démonstration', contenu, commentaire: 'Démonstration' });
    aller(g.diagramme.id);
  }

  // Trois repères au premier schéma : une carte, les filtres, le bouton Modifier. Puis on laisse faire.
  function montrerReperes() {
    try { if (sessionStorage.getItem('atlas.reperes') !== '1') return; sessionStorage.removeItem('atlas.reperes'); } catch (x) { return; }
    const ETAPES = [
      ['#svg .node', 'Cliquez une carte pour lire sa fiche', 'L’Inspecteur s’ouvre à droite. Échap le referme.'],
      ['#btnFiltres', 'Filtrez les liens', 'Le bouton « Filtres » ouvre les catégories et les statuts. « Tout » enlève le filtre.'],
      ['#btnModifier', 'Rangez les cartes avec Modifier', 'Puis enregistrez : chaque enregistrement garde une version.'],
    ].filter(([sel]) => document.querySelector(sel));
    if (!ETAPES.length) return;
    let i = 0;
    const anneau = h('div', { class: 'repere-anneau', 'aria-hidden': 'true' });
    const petit = h('small', null), titre = h('h2', { id: 'repere-t' }), texte = h('p', null);
    const suivant = h('button', { class: 'pri', type: 'button', id: 'btnRepereSuivant', onclick: () => { i++; if (i >= ETAPES.length) finir(); else poser(); } });
    const carte = h('div', { class: 'repere', id: 'repere', role: 'dialog', 'aria-labelledby': 'repere-t', onkeydown: ev => { if (ev.key === 'Escape') { ev.stopPropagation(); finir(); } } }, petit, titre, texte,
      h('div', { class: 'rang' }, h('button', { type: 'button', id: 'btnReperePasser', onclick: () => finir() }, 'Passer'), suivant));
    function placer() {
      const c = document.querySelector(ETAPES[i][0]); if (!c) return;
      const r = c.getBoundingClientRect(), k = carte.getBoundingClientRect(), m = 12;
      Object.assign(anneau.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
      const haut = r.bottom + m + k.height < innerHeight ? r.bottom + m : Math.max(m, r.top - m - k.height);
      Object.assign(carte.style, { left: Math.max(m, Math.min(innerWidth - k.width - m, r.left)) + 'px', top: haut + 'px' });
    }
    function poser() {
      petit.textContent = 'Repère ' + (i + 1) + ' sur ' + ETAPES.length; titre.textContent = ETAPES[i][1]; texte.textContent = ETAPES[i][2];
      suivant.textContent = i === ETAPES.length - 1 ? 'Terminer' : 'Suivant';
      placer(); suivant.focus();
    }
    function finir() { try { localStorage.setItem('atlas.reperes', 'vus'); } catch (x) {} carte.remove(); anneau.remove(); removeEventListener('resize', placer); removeEventListener('hashchange', finir); }
    document.body.append(anneau, carte); addEventListener('resize', placer); addEventListener('hashchange', finir, { once: true });
    poser();
  }

  // Fenêtre « Nouveau projet » : nom, description, mention de diffusion, aperçu du signe de la planche.
  function dialogueNouveauProjet(numero) {
    const nom = h('input', { id: 'np-nom', name: 'nom', required: true, maxLength: 120, autocomplete: 'off' });
    const desc = h('textarea', { id: 'np-desc', name: 'description', rows: 2, maxLength: 160, 'aria-describedby': 'np-desc-aide' });
    const compteur = h('span', { style: 'font-family:var(--f-mono)' }, '0 / 160');
    const signe = h('span', { 'aria-hidden': 'true' }), legende = h('b', null);
    const majSigne = () => { const v = window.AtlasGlobe.vignette(nom.value || 'Nouveau projet', { taille: 64 }); signe.innerHTML = v.svg; legende.textContent = 'Planche ' + numero + ' · ' + v.coord; };
    nom.addEventListener('input', majSigne); desc.addEventListener('input', () => { compteur.textContent = desc.value.length + ' / 160'; });
    const err = h('div', { class: 'aerr', role: 'alert' }), creer = h('button', { class: 'abtn principal', type: 'submit' }, 'Créer le projet');
    const d = h('dialog', { class: 'dlg-projet', id: 'dlgNouveauProjet', 'aria-labelledby': 'np-t' },
      h('div', { class: 'tete' }, h('h2', { id: 'np-t' }, 'Nouveau projet'), h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Fermer', onclick: () => d.close() }, icone(ICONES.croix))),
      h('form', { onsubmit: async ev => { ev.preventDefault(); err.textContent = ''; creer.disabled = true;
        try { const r = await api('POST', '/api/projets', { nom: nom.value, description: desc.value, diffusion: d.querySelector('#np-dif').value }); d.close(); aller('projet/' + r.projet.id); } catch (x) { err.textContent = x.message; creer.disabled = false; } } },
        h('div', { class: 'fld' }, h('label', { for: 'np-nom' }, 'Nom ', h('small', null, '(obligatoire)')), nom),
        h('div', { class: 'fld' }, h('label', { for: 'np-desc' }, 'Description ', h('small', null, '(facultative)')), desc, h('span', { class: 'help', id: 'np-desc-aide' }, h('span', null, 'Deux lignes au plus sur la carte.'), compteur)),
        h('div', { class: 'fld' }, h('label', { for: 'np-dif' }, 'Mention de diffusion ', h('small', null, '(facultative)')), h('input', { id: 'np-dif', name: 'diffusion', maxLength: 80, list: 'np-dif-liste', 'aria-describedby': 'np-dif-aide', style: 'font-family:var(--f-mono)' }),
          h('datalist', { id: 'np-dif-liste' }, ['DIFFUSION RESTREINTE', 'CONFIDENTIEL', 'INTERNE'].map(v => h('option', { value: v }))), h('span', { class: 'help', id: 'np-dif-aide' }, 'Affichée sur la carte du projet et sur les exports.')),
        h('div', { class: 'signe', 'aria-live': 'polite' }, signe, h('div', null, legende, h('small', null, 'Le signe du projet est tiré de son nom. Aucune image à fournir.'))),
        err, h('div', { class: 'pied' }, h('button', { class: 'abtn', type: 'button', onclick: () => d.close() }, 'Annuler'), creer)));
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d); majSigne(); d.showModal(); nom.focus();
  }

  // Mes projets : barre latérale et cartes. Chaque projet a un numéro (ordre de création) et un globe centré sur des
  // coordonnées tirées de son identifiant : un renommage ne les change pas.
  const CADENAS = '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';
  async function ecranProjets(u, message) {
    if (barre) { barre.remove(); barre = null; }
    brancherMenus(); appliquerTheme(true);
    const { projets } = await api('GET', '/api/projets');
    const G = window.AtlasGlobe;
    const pl = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : ''), deux = n => String(n).padStart(2, '0');
    [...projets].sort((a, b) => String(a.cree_le).localeCompare(String(b.cree_le))).forEach((p, i) => { p.num = deux(i + 1); });
    const miens = projets.filter(p => p.role === 'proprietaire').length, partages = projets.length - miens, suivant = deux(projets.length + 1);
    const lire = (cle, defaut) => { try { return localStorage.getItem(cle) || defaut; } catch (x) { return defaut; } };
    const garder = (cle, v) => { try { localStorage.setItem(cle, v); } catch (x) {} };
    const etat = { q: '', filtre: 'tous', tri: lire('atlas.projets.tri', 'modif'), vue: lire('atlas.projets.vue', projets.length > 12 ? 'liste' : 'cartes'), renomme: null };
    const importer = importerAvecApercu(null);
    const modele = () => { const b = new Blob([window.AtlasXlsx.ecrireXlsx(window.AtlasImport.feuillesModele())], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), a = h('a', { href: URL.createObjectURL(b), download: 'modele-atlas.xlsx' }); document.body.appendChild(a); a.click(); a.remove(); };
    const nouveau = () => dialogueNouveauProjet(suivant);
    const roleTag = p => h('span', { class: 'tag' + (p.role === 'proprietaire' ? ' pri' : p.role === 'editeur' ? ' ok' : '') }, ROLES[p.role]);
    const globe = (cle, options) => { const s = h('span', { 'aria-hidden': 'true', style: 'display:contents' }); const v = G.vignette(cle, options); s.innerHTML = v.svg; return [s, v.coord]; };
    const badge = p => p.diffusion ? h('span', { class: 'badge-dif' }, icone(CADENAS), p.diffusion) : null;
    const redessinerTout = () => ecranProjets(u, message);

    // --- Carte d'un projet ---
    function carte(p) {
      const [dessin, coord] = globe(p.id), hid = 'pj-n' + p.id;
      const renommer = async valeur => { const v = valeur.trim(); etat.renomme = null; if (v && v !== p.nom) { try { Object.assign(p, (await api('PATCH', `/api/projets/${p.id}`, { nom: v })).projet); } catch (x) { alert('Projet non renommé.\n' + x.message); } } dessiner(); const l = document.getElementById(hid); if (l) l.focus(); };
      const champ = h('input', { id: 'pj-r' + p.id, value: p.nom, maxLength: 120, 'aria-describedby': 'pj-ra' + p.id, onkeydown: ev => { if (ev.key === 'Enter') { ev.preventDefault(); renommer(ev.target.value); } else if (ev.key === 'Escape') { ev.stopPropagation(); etat.renomme = null; dessiner(); const l = document.getElementById(hid); if (l) l.focus(); } }, onblur: ev => { if (etat.renomme === p.id) renommer(ev.target.value); } });
      const menu = p.role === 'proprietaire' ? h('details', { class: 'menu plmenu' },
        h('summary', { class: 'ibtn', 'aria-label': 'Actions pour ' + p.nom }, icone(ICONES.points)),
        h('div', { class: 'menulist' },
          h('button', { class: 'abtn', type: 'button', 'data-action': 'renommer', onclick: ev => { ev.target.closest('details').open = false; etat.renomme = p.id; dessiner(); const c = document.getElementById('pj-r' + p.id); if (c) { c.focus(); c.select(); } } }, icone('<path d="M4 20h4L19 9l-4-4L4 16z"/>'), 'Renommer'),
          h('button', { class: 'abtn', type: 'button', 'data-action': 'parametres', onclick: ev => { ev.target.closest('details').open = false; dialogueProjet(p, dessiner); } }, icone(ICONES.reglages), 'Paramètres du projet'))) : null;
      const noms = Array.isArray(p.premiers_membres) ? p.premiers_membres : [], montres = noms.slice(0, 3), reste = p.membres - montres.length;
      return h('article', { class: 'plcard', 'data-projet': p.id, 'aria-labelledby': hid },
        h('div', { class: 'vignette dotgrid', 'aria-hidden': 'true' }, dessin, h('span', { class: 'pl' }, p.num), h('span', { class: 'coord' }, coord), badge(p)),
        p.diffusion ? h('span', { class: 'sr-only' }, 'Mention de diffusion : ' + p.diffusion + '.') : null,
        h('div', { class: 'plbody' },
          etat.renomme === p.id
            ? h('div', { class: 'fld' }, h('label', { for: 'pj-r' + p.id, class: 'sr-only' }, 'Nouveau nom du projet'), champ, h('span', { class: 'help', id: 'pj-ra' + p.id }, 'Entrée : valider · Échap : annuler'))
            : h('a', { class: 'plname', id: hid, href: '#projet/' + p.id }, p.nom),
          p.description ? h('p', { class: 'pldesc' }, p.description) : null),
        h('div', { class: 'plmeta' }, h('span', { class: 'chipm' }, icone(ICONES.schema), pl(p.diagrammes, 'diagramme')), h('span', { class: 'chipm', title: dateFr(p.maj_le) }, icone(ICONES.horloge), 'Modifié le ' + jourFr(p.maj_le))),
        h('div', { class: 'plfoot' },
          h('span', { class: 'avatars', role: 'img', 'aria-label': pl(p.membres, 'membre') + (noms.length ? ' : ' + noms.join(', ') + (p.membres > noms.length ? '…' : '') : '') }, montres.map(n => h('span', { title: n }, initiales(n))), reste > 0 ? h('span', { title: reste + ' de plus' }, '+' + reste) : null),
          roleTag(p), menu));
    }
    // --- Ligne de la liste ---
    function ligne(p) {
      const coord = G.vignette(p.id, { taille: 30, simple: true }).coord;
      return h('tr', { 'data-projet': p.id },
        h('td', null, h('div', { class: 'projet' }, h('span', { class: 'num', 'aria-hidden': 'true' }, p.num), h('div', null, h('a', { href: '#projet/' + p.id }, p.nom), h('small', null, coord)))),
        h('td', null, roleTag(p)), h('td', { class: 'opt', style: 'font-family:var(--f-mono)' }, String(p.diagrammes)), h('td', { class: 'opt', style: 'font-family:var(--f-mono)' }, String(p.membres)),
        h('td', { class: 'opt' }, badge(p) || ''), h('td', { class: 'opt2', style: 'color:var(--muted);white-space:nowrap' }, jourFr(p.maj_le)));
    }

    const zone = h('div', { id: 'zoneProjets' }), compteur = h('p', { id: 'compteurProjets' }), avisQuotas = h('div', { id: 'avisQuotas' });
    const TRIS = { modif: (a, b) => String(b.maj_le).localeCompare(String(a.maj_le)), nom: (a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }), creation: (a, b) => String(b.cree_le).localeCompare(String(a.cree_le)) };
    function dessiner() {
      const q = norm(etat.q.trim());
      const vus = projets.filter(p => (etat.filtre === 'tous' || (etat.filtre === 'miens') === (p.role === 'proprietaire')) && (!q || norm(p.nom + ' ' + (p.description || '')).includes(q))).sort(TRIS[etat.tri] || TRIS.modif);
      compteur.textContent = !projets.length ? 'Aucun projet pour l’instant.' : pl(projets.length, 'projet') + (partages ? ' · ' + partages + ' partagé' + (partages > 1 ? 's' : '') + ' avec vous' : '') + (vus.length !== projets.length ? ' · ' + vus.length + ' affiché' + (vus.length > 1 ? 's' : '') : '');
      if (!projets.length) return zone.replaceChildren(vide());
      if (!vus.length) return zone.replaceChildren(h('section', { class: 'pj-rien', role: 'status', id: 'aucunProjet' }, icone(ICONES.loupe), h('h2', null, etat.q.trim() ? 'Aucun projet ne correspond à « ' + etat.q.trim() + ' ».' : 'Aucun projet dans ce filtre.'), h('p', null, 'Vérifiez l’orthographe ou changez de filtre.'),
        h('button', { class: 'abtn', type: 'button', onclick: () => { etat.q = ''; etat.filtre = 'tous'; recherche.value = ''; majOutils(); dessiner(); recherche.focus(); } }, 'Effacer la recherche')));
      if (etat.vue === 'liste') return zone.replaceChildren(h('table', { class: 'pltable', id: 'tableProjets' }, h('caption', { class: 'sr-only' }, 'Liste des projets'),
        h('thead', null, h('tr', null, ...[['Projet'], ['Rôle'], ['Diagrammes', 'opt'], ['Membres', 'opt'], ['Diffusion', 'opt'], ['Modifié', 'opt2']].map(([t, c]) => h('th', { scope: 'col', class: c || '' }, t)))),
        h('tbody', null, vus.map(ligne))));
      zone.replaceChildren(h('div', { class: 'plgrid', id: 'grilleProjets' }, vus.map(carte),
        projets.length < 4 && !q && etat.filtre === 'tous' ? h('div', { class: 'plcard add' }, icone(ICONES.plus), h('b', null, 'Ajoutez un projet'), h('span', null, 'Un nouveau projet, ou une matrice de flux à importer.'),
          h('div', { class: 'aactions', style: 'margin:0;justify-content:center' }, h('button', { class: 'abtn', type: 'button', onclick: nouveau }, 'Nouveau projet'), boutonFichier('Importer', importer, 'abtn fantome'))) : null));
    }
    // --- Aucun projet : premier usage ---
    function vide() {
      const dessin = h('span', { 'aria-hidden': 'true', style: 'display:contents' }); dessin.innerHTML = G.vignette('atlas', { taille: 220 }).svg;
      return h('section', { class: 'pj-vide', 'aria-labelledby': 'pj-vide' }, dessin,
        h('div', null, h('h2', { id: 'pj-vide' }, 'Créez votre premier projet'),
          h('p', null, 'Commencez par une matrice de flux : Atlas en tire le schéma, la matrice et l’architecture. Vous pourrez tout retoucher ensuite.'),
          h('div', { class: 'pj-tuiles' },
            boutonFichier('Importer une matrice', importer, 'pj-tuile pri', [h('span', { class: 'reco' }, 'Recommandé'), icone(ICONES.import), h('b', null, 'Importer une matrice de flux'), h('small', null, 'Excel, CSV, draw.io, Mermaid, Docker Compose, Kubernetes, Nmap ou Terraform. Un aperçu précède la création.')]),
            boutonDossier(importer, 'pj-tuile', [icone(ICONES.import), h('b', null, 'Importer un dépôt de code'), h('small', null, 'Un dossier JavaScript, TypeScript, Python ou Go : ses modules, leurs liens, les bases et services cités.')]),
            h('button', { class: 'pj-tuile', type: 'button', id: 'btnModeleProjets', onclick: modele }, icone(ICONES.modele), h('b', null, 'Télécharger le modèle à remplir'), h('small', null, 'Une ligne par flux.')),
            DEMO ? h('button', { class: 'pj-tuile', type: 'button', id: 'btnDemo', onclick: async ev => { const b = ev.currentTarget; b.disabled = true; try { await creerDemonstration(); } catch (x) { b.disabled = false; alert('Démonstration non créée.\n' + x.message); } } }, icone(ICONES.cartes), h('b', null, 'Explorer la démonstration'), h('small', null, 'Boutique en ligne fictive.')) : null),
          h('p', { class: 'pj-lien' }, 'Le fichier est lu dans votre navigateur, puis enregistré sur ce serveur Atlas. Rien ne part ailleurs. ', h('button', { type: 'button', class: 'linkbtn', id: 'btnNouveauProjet', onclick: nouveau }, 'Créer un projet vide'))));
    }

    // --- Outils : recherche, tri, affichage. Les filtres sont dans la barre latérale ; sous 900 px, ils reviennent ici. ---
    const effacer = h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Effacer la recherche', hidden: true, onclick: () => { recherche.value = ''; etat.q = ''; majOutils(); dessiner(); recherche.focus(); } }, icone(ICONES.croix));
    const recherche = h('input', { id: 'rechercheProjets', type: 'search', placeholder: 'Rechercher un projet ou une description', 'aria-keyshortcuts': 'Control+K', oninput: ev => { etat.q = ev.target.value; majOutils(); dessiner(); } });
    const segment = (nom, cle, options, apres, classe) => h('div', { class: 'seg' + (classe ? ' ' + classe : ''), role: 'radiogroup', 'aria-label': nom, 'data-seg': cle }, options.map(([v, contenu, label]) => h('button', { type: 'button', role: 'radio', 'data-v': v, 'aria-label': label || null, 'aria-checked': 'false', onclick: () => { etat[cle] = v; if (apres) apres(v); majOutils(); dessiner(); } }, contenu)));
    const tri = h('select', { id: 'triProjets', 'aria-label': 'Trier', onchange: ev => { etat.tri = ev.target.value; garder('atlas.projets.tri', etat.tri); dessiner(); } }, [['modif', 'Modifiés récemment'], ['nom', 'Nom (A à Z)'], ['creation', 'Créés récemment']].map(([v, l]) => h('option', { value: v, selected: v === etat.tri }, l)));
    const FILTRES = [['tous', 'Tous les projets', projets.length], ['miens', 'Les miens', miens], ['partages', 'Partagés avec moi', partages]];
    const outils = h('div', { class: 'pj-tools', role: 'search' },
      h('div', { class: 'pj-search' }, h('label', { for: 'rechercheProjets', class: 'sr-only' }, 'Rechercher un projet'), icone(ICONES.loupe), recherche, h('kbd', { 'aria-hidden': 'true' }, 'Ctrl K'), effacer),
      segment('Filtrer', 'filtre', FILTRES.map(([v, l]) => [v, l.replace(' les projets', '')]), null, 'pj-filtres'),
      tri,
      segment('Affichage', 'vue', [['cartes', icone(ICONES.cartes), 'Cartes'], ['liste', icone(ICONES.liste), 'Liste']], v => garder('atlas.projets.vue', v)));
    const liensFiltre = FILTRES.map(([v, l, n]) => h('button', { class: 'side-link', type: 'button', 'data-filtre': v, 'aria-pressed': 'false', onclick: () => { etat.filtre = v; majOutils(); dessiner(); } }, l, h('span', { class: 'n' }, String(n))));
    function majOutils() {
      effacer.hidden = !etat.q; outils.querySelector('kbd').hidden = !!etat.q;
      outils.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === etat[g.dataset.seg]))));
      liensFiltre.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filtre === etat.filtre)));
    }

    // --- Menu du compte : dans la carte du bas de la barre latérale, et dans la barre du haut sous 900 px ---
    const sombre = themeSombre();
    const menuDuCompte = id => h('details', { class: 'menu', id },
      h('summary', { class: 'ibtn', 'aria-label': 'Compte de ' + u.nom }, id === 'menuCompte' ? icone(ICONES.points) : h('span', { class: 'avatar' }, initiales(u.nom))),
      h('div', { class: 'menulist' },
        h('div', { class: 'menuinfo' }, h('b', null, u.nom), h('small', null, u.email), u.admin ? h('span', { class: 'tag pri', style: 'margin-top:6px;align-self:flex-start' }, 'Administrateur') : null),
        h('span', { class: 'sep' }),
        h('button', { class: 'abtn', type: 'button', id: id === 'menuCompte' ? 'btnMonCompte' : null, onclick: ev => { ev.target.closest('details').open = false; dialogueMonCompte(u); } }, icone(ICONES.comptes), 'Mon compte'),
        h('button', { class: 'abtn bascule', type: 'button', id: id === 'menuCompte' ? 'btnTheme' : null, role: 'switch', 'aria-checked': String(sombre), onclick: () => { try { localStorage.setItem('atlas.theme', sombre ? 'clair' : 'sombre'); } catch (x) {} appliquerTheme(true); redessinerTout(); } }, h('span', { style: 'display:inline-flex;align-items:center;gap:6px' }, icone(ICONES.lune), 'Thème sombre'), h('small', null, sombre ? 'activé' : 'désactivé')),
        h('button', { class: 'abtn', type: 'button', id: id === 'menuCompte' ? 'btnDeconnexion' : null, onclick: async () => { await api('DELETE', '/api/session'); location.hash = ''; location.reload(); } }, icone(ICONES.sortie), 'Se déconnecter')));
    const marque = () => h('a', { class: 'side-brand', href: '#projets' }, h('img', { src: 'assets/atlas-icone.svg', width: 28, height: 28, alt: '' }), 'Atlas');
    const lienCote = (attrs, dessin, texte) => h(attrs.href ? 'a' : 'button', Object.assign({ class: 'side-link', type: attrs.href ? null : 'button' }, attrs), icone(dessin), texte);
    const cote = h('nav', { class: 'side', id: 'barreLaterale', 'aria-label': 'Navigation' }, marque(),
      h('h2', { class: 'side-sec' }, 'Projets'), ...liensFiltre,
      h('h2', { class: 'side-sec' }, 'Démarrer'),
      boutonFichier('Importer une matrice', importer, 'side-link', [icone(ICONES.import), 'Importer une matrice']),
      boutonDossier(importer, 'side-link', [icone(ICONES.import), 'Importer un dépôt de code']),
      lienCote({ id: 'btnModeleProjets2', onclick: modele }, ICONES.modele, 'Télécharger le modèle'),
      h('h2', { class: 'side-sec' }, 'Outils'),
      lienCote({ href: '#tableau', id: 'lienTableau' }, '<path d="M4 20V11M10 20V5M16 20v-6M3 20h18"/>', 'Tableau de bord'),
      lienCote({ href: '#agents', id: 'lienAgents' }, ICONES.agent, 'Agents'),
      lienCote({ href: '#aide', id: 'lienAide' }, '<circle cx="12" cy="12" r="8.500"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 1-1 1.700M12 16.500h.01"/>', 'Aide'),
      lienDepot('side-link', 'lienDepot'),
      u.admin ? h('h2', { class: 'side-sec' }, 'Administration') : null,
      u.admin ? lienCote({ id: 'btnComptes', onclick: () => dialogueComptes() }, ICONES.comptes, 'Comptes') : null,
      u.admin ? lienCote({ id: 'btnAvisRecus', onclick: () => dialogueAvisRecus() }, BULLE, 'Avis reçus') : null,
      u.admin ? lienCote({ id: 'btnReglagesAssistant', onclick: () => dialogueAssistant() }, ETOILE, 'Assistant') : null,
      h('div', { class: 'side-user' }, h('span', { class: 'avatar', 'aria-hidden': 'true' }, initiales(u.nom)), h('span', { class: 'qui' }, h('b', null, u.nom), h('small', null, u.email)), menuDuCompte('menuCompte')));
    const haut = h('header', { class: 'topbar' }, marque(), h('span', { class: 'pousse' }),
      u.admin ? h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Comptes', onclick: () => dialogueComptes() }, icone(ICONES.comptes)) : null,
      h('a', { class: 'ibtn', href: '#agents', 'aria-label': 'Agents' }, icone(ICONES.agent)), menuDuCompte('menuCompteHaut'));

    const e = ecran(h('div', { class: 'app' }, cote,
      h('div', { style: 'min-width:0' }, haut,
        h('main', { class: 'content', id: 'contenuProjets' },
          h('div', { class: 'pj-head' },
            h('div', null, h('h1', null, 'Mes projets'), compteur),
            projets.length ? h('div', { class: 'pj-actions' },
              boutonFichier('Importer une matrice', importer, 'abtn', [icone(ICONES.import), 'Importer une matrice']),
              h('button', { class: 'abtn principal', type: 'button', id: 'btnNouveauProjet', onclick: nouveau }, icone(ICONES.plus), 'Nouveau projet'),
              h('p', { class: 'pj-aide' }, 'Import : Excel, CSV, draw.io, Mermaid, Docker Compose, Kubernetes, Nmap ou Terraform.')) : null),
          message ? h('p', { class: 'aerr', role: 'alert' }, message) : null,
          avisQuotas,
          projets.length ? outils : null,
          zone,
          h('footer', { class: 'apied', id: 'apied' }, signature())))));
    e.className = 'aecran table';
    // Ctrl K : la recherche, comme dans l'éditeur.
    if (ecranProjets.raccourci) document.removeEventListener('keydown', ecranProjets.raccourci);
    ecranProjets.raccourci = ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k' && document.getElementById('rechercheProjets') && !window.__arch) { ev.preventDefault(); recherche.focus(); recherche.select(); } };
    document.addEventListener('keydown', ecranProjets.raccourci);
    majOutils(); dessiner();
    if (!u.admin) avertirQuotas(avisQuotas, u);
  }

  function ecranProjetVide(u, vue) {
    const peut = vue.projet.role !== 'lecteur', proprietaire = vue.projet.role === 'proprietaire';
    barreUtilisateur(u, h('button', { class: 'abtn', type: 'button', onclick: () => aller('projets') }, '← Projets'), h('span', { class: 'pnom' }, vue.projet.nom));
    const modele = () => { const b = new Blob([window.AtlasXlsx.ecrireXlsx(window.AtlasImport.feuillesModele())], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), a = h('a', { href: URL.createObjectURL(b), download: 'modele-atlas.xlsx' }); document.body.appendChild(a); a.click(); a.remove(); };
    const dessin = h('span', { 'aria-hidden': 'true', style: 'display:contents' }); dessin.innerHTML = window.AtlasGlobe.vignette(vue.projet.nom, { taille: 260 }).svg;
    const e = ecran(h('div', { class: 'pj-main' },
      h('section', { class: 'pj-vide', 'aria-labelledby': 'pj-vide' }, dessin,
        h('div', null, h('h1', { id: 'pj-vide' }, vue.projet.nom),
          h('p', null, peut ? 'Ce projet n’a pas encore de diagramme. Importez une matrice de flux : Atlas en tire le schéma, la matrice et l’architecture.' : 'Ce projet n’a pas encore de diagramme. Vous êtes lecteur : seul un éditeur peut en ajouter un.'),
          peut ? h('div', { class: 'pj-tuiles' },
            boutonFichier('Importer une matrice', importerAvecApercu({ projetId: vue.projet.id }), 'pj-tuile pri', [icone(ICONES.import), h('b', null, 'Importer une matrice de flux'), h('small', null, 'Excel, CSV, draw.io, Mermaid, Compose, Kubernetes, Nmap, Terraform ou JSON. Un aperçu précède la création.')]),
            boutonDossier(importerAvecApercu({ projetId: vue.projet.id }), 'pj-tuile', [icone(ICONES.import), h('b', null, 'Importer un dépôt de code'), h('small', null, 'Un dossier JavaScript, TypeScript, Python ou Go.')]),
            h('button', { class: 'pj-tuile', type: 'button', id: 'btnModeleProjets', onclick: modele }, icone(ICONES.modele), h('b', null, 'Télécharger le modèle à remplir'), h('small', null, 'Une ligne par flux.'))) : null,
          proprietaire ? h('div', { class: 'aactions', style: 'margin:16px 0 0' },
            h('button', { class: 'abtn', type: 'button', onclick: () => dialoguePartage(vue.projet, null) }, 'Partager'),
            h('button', { class: 'abtn', type: 'button', id: 'btnRenommerProjet', onclick: () => dialogueProjet(vue.projet, () => ecranProjetVide(u, vue)) }, 'Paramètres du projet')) : null))));
    e.className = 'aecran table';
  }

  // ---------- Dialogues ----------
  // Partage : deux onglets. « Membres » pour les comptes du projet, « Liens publics » pour la lecture seule sans compte.
  let ongletPartage = 'membres', lienOuvert = null;
  function dialoguePartage(projet, diagrammeCourant) {
    dialogue('Partager « ' + projet.nom + ' »', async (corps, rafraichir, d) => {
      const proprietaire = projet.role === 'proprietaire';
      if (!proprietaire) ongletPartage = 'membres';
      const vue = await api('GET', `/api/projets/${projet.id}`);
      const lignesMembres = vue.membres.map(m => h('div', { class: 'aligne' },
        h('span', { class: 'g' }, m.nom, h('div', { class: 'm' }, m.email)),
        proprietaire ? h('select', { 'aria-label': 'Rôle de ' + m.nom, onchange: async ev => { try { await api('PATCH', `/api/projets/${projet.id}/membres/${m.id}`, { role: ev.target.value }); } catch (x) { alert(x.message); } rafraichir(); } },
          Object.entries(ROLES).map(([k, l]) => h('option', { value: k, selected: k === m.role }, l))) : h('span', { class: 'm' }, ROLES[m.role]),
        proprietaire ? h('button', { class: 'abtn danger', type: 'button', onclick: async () => { if (!confirm('Retirer ' + m.nom + ' du projet ?')) return; try { await api('DELETE', `/api/projets/${projet.id}/membres/${m.id}`); } catch (x) { alert(x.message); } rafraichir(); } }, 'Retirer') : null));
      const membres = [h('h3', null, vue.membres.length + ' membre' + (vue.membres.length > 1 ? 's' : '')), ...lignesMembres];
      if (proprietaire) membres.push(h('h3', null, 'Ajouter un membre'), formulaire([
        champ('Adresse e-mail de son compte', 'email', { type: 'email' }),
        h('label', null, 'Rôle', h('select', { name: 'role' }, h('option', { value: 'lecteur' }, 'Lecteur : consulte'), h('option', { value: 'editeur' }, 'Éditeur : modifie les diagrammes'), h('option', { value: 'proprietaire' }, 'Propriétaire : gère le projet'))),
      ], 'Ajouter', async v => { await api('POST', `/api/projets/${projet.id}/membres`, v); rafraichir(); }));
      const liens = [];
      if (proprietaire) {
        const { partages } = await api('GET', `/api/projets/${projet.id}/partages`);
        const etat = p => p.revoque_le ? 'révoqué' : (p.expire_le && new Date(p.expire_le) <= new Date() ? 'expiré' : 'actif');
        const zoneLien = h('div', { role: 'status' });
        const dire = t => { const z = document.getElementById('zoneLienCree'); if (z) z.replaceChildren(h('p', { class: 'aok' }, t)); };
        const simulations = diagrammeCourant && diagrammeCourant.contenu && diagrammeCourant.contenu.SCN ? Object.entries(diagrammeCourant.contenu.SCN) : [];
        liens.push(h('p', { class: 'm' }, 'Un lien public montre le projet en lecture seule, sans compte. Toute personne qui a le lien peut l’ouvrir.'),
          h('h3', null, 'Créer un lien'),
          formulaire([
            h('label', null, 'Ce que le lien montre', h('select', { name: 'portee' }, h('option', { value: '' }, 'Tout le projet'), diagrammeCourant ? h('option', { value: diagrammeCourant.id }, 'Seulement « ' + diagrammeCourant.nom + ' »') : null)),
            h('label', null, 'Durée', h('select', { name: 'jours' }, h('option', { value: '7' }, '7 jours'), h('option', { value: '30' }, '30 jours'), h('option', { value: '' }, 'Sans date de fin'))),
            h('label', null, 'Mot de passe (facultatif)', h('input', { name: 'motDePasse', id: 'mdpLien', type: 'text', minLength: 6, maxLength: 200, autocomplete: 'off', placeholder: 'Vide : le lien suffit' }),
              h('span', { class: 'm' }, '6 caractères au moins. Transmettez-le par un autre canal que le lien.')),
            simulations.length ? h('label', null, 'À l’arrivée du visiteur', h('select', { name: 'lecture', id: 'choixLecture' }, h('option', { value: '' }, 'Ne rien jouer'), simulations.map(([k, sc]) => h('option', { value: k }, 'Jouer « ' + (sc.name || k) + ' »'))),
              h('span', { class: 'm' }, 'La simulation démarre toute seule sur « ' + diagrammeCourant.nom + ' ». Le visiteur peut la mettre en pause.')) : null,
          ].filter(Boolean), 'Créer le lien', async v => {
            const r = await api('POST', `/api/projets/${projet.id}/partages`, { diagrammeId: v.portee || undefined, expireLe: v.jours ? new Date(Date.now() + v.jours * 864e5).toISOString() : undefined, motDePasse: v.motDePasse || undefined, lecture: v.lecture ? { diagrammeId: diagrammeCourant.id, simulation: v.lecture } : undefined });
            // Le lien reprend l'adresse sur laquelle on se trouve (domaine personnalisé compris), pas celle réglée sur le serveur.
            const url = location.origin + '/?partage=' + r.partage.jeton;
            await rafraichir();
            const z = document.getElementById('zoneLienCree');
            if (z) z.replaceChildren(h('p', { class: 'aok' }, 'Lien créé. Copiez-le maintenant : il ne sera plus affiché.' + (r.partage.protege ? ' Le mot de passe ne sera plus affiché non plus.' : '')), h('div', { class: 'aurl', id: 'aurl' }, url),
              h('button', { class: 'abtn', type: 'button', onclick: ev => navigator.clipboard.writeText(url).then(() => { ev.target.textContent = '✓ Copié'; }).catch(() => prompt('Copier :', url)) }, 'Copier le lien'));
          }), Object.assign(zoneLien, { id: 'zoneLienCree' }),
          h('h3', null, partages.length ? partages.length + ' lien' + (partages.length > 1 ? 's' : '') : 'Liens'),
          h('div', { id: 'listeLiens' }, partages.length ? partages.map(p => h('div', { class: 'aligne' },
            h('span', { class: 'g' }, p.diagramme ? 'Diagramme « ' + p.diagramme + ' »' : 'Tout le projet',
              h('div', { class: 'm' }, `créé le ${dateFr(p.cree_le)}${p.auteur ? ' par ' + p.auteur : ''} · ${p.expire_le ? 'fin le ' + dateFr(p.expire_le) : 'sans date de fin'}${p.protege ? ' · protégé par mot de passe' : ''}${p.lecture_simulation ? ' · joue « ' + (p.lecture || p.lecture_simulation) + ' » à l’arrivée' : ''}`)),
            h('span', { class: 'tag' + (etat(p) === 'actif' ? ' ok' : '') }, etat(p)),
            etat(p) === 'actif' ? h('button', { class: 'abtn', type: 'button', 'data-action': 'mdp-lien', 'aria-expanded': String(lienOuvert === p.id), onclick: () => { lienOuvert = lienOuvert === p.id ? null : p.id; rafraichir(); } }, p.protege ? 'Mot de passe…' : 'Protéger…') : null,
            etat(p) === 'actif' ? h('button', { class: 'abtn danger', type: 'button', onclick: async () => { if (!confirm('Révoquer ce lien ? Il cessera de fonctionner tout de suite.')) return; await api('DELETE', `/api/partages/${p.id}`); rafraichir(); } }, 'Révoquer') : null,
            lienOuvert === p.id && etat(p) === 'actif' ? h('form', { class: 'rang', style: 'flex-basis:100%;display:flex;flex-wrap:wrap;gap:8px;align-items:center', onsubmit: async ev => { ev.preventDefault(); const v = ev.target.elements.mdp.value;
                if (v.length < 6) return alert('Mot de passe du lien : 6 caractères au moins.');
                try { await api('PATCH', `/api/partages/${p.id}`, { motDePasse: v }); lienOuvert = null; await rafraichir(); dire('Mot de passe du lien ' + (p.protege ? 'changé' : 'fixé') + '. Le lien lui-même ne change pas.'); } catch (x) { alert('Mot de passe non modifié.\n' + x.message); } } },
              h('input', { name: 'mdp', type: 'text', minLength: 6, maxLength: 200, autocomplete: 'off', 'aria-label': 'Nouveau mot de passe du lien', placeholder: '6 caractères au moins', style: 'max-width:220px' }),
              h('button', { class: 'abtn principal', type: 'submit' }, p.protege ? 'Changer le mot de passe' : 'Fixer le mot de passe'),
              p.protege ? h('button', { class: 'abtn', type: 'button', 'data-action': 'retirer-mdp', onclick: async () => { if (!confirm('Retirer le mot de passe ? Le lien suffira pour ouvrir le projet.')) return; try { await api('PATCH', `/api/partages/${p.id}`, { motDePasse: null }); lienOuvert = null; await rafraichir(); dire('Mot de passe retiré : le lien suffit.'); } catch (x) { alert(x.message); } } }, 'Retirer le mot de passe') : null) : null))
            : h('p', { class: 'm' }, 'Aucun lien pour l’instant.')));
      }
      const panneaux = { membres: h('div', { role: 'tabpanel', id: 'pan-membres', 'aria-labelledby': 'ong-membres' }, ...membres), liens: h('div', { role: 'tabpanel', id: 'pan-liens', 'aria-labelledby': 'ong-liens' }, ...liens) };
      const noms = proprietaire ? [['membres', 'Membres'], ['liens', 'Liens publics']] : [['membres', 'Membres']];
      const choisir = k => { ongletPartage = k; boutons.forEach(b => { const actif = b.dataset.onglet === k; b.setAttribute('aria-selected', String(actif)); b.tabIndex = actif ? 0 : -1; }); Object.entries(panneaux).forEach(([n, p]) => { p.hidden = n !== k; }); };
      const boutons = noms.map(([k, l]) => h('button', { type: 'button', role: 'tab', id: 'ong-' + k, 'data-onglet': k, 'aria-controls': 'pan-' + k, onclick: () => choisir(k) }, l));
      const liste = h('div', { class: 'aonglets', role: 'tablist', 'aria-label': 'Partage', onkeydown: ev => { if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return; const i = boutons.findIndex(b => b.dataset.onglet === ongletPartage), n = boutons[(i + (ev.key === 'ArrowRight' ? 1 : -1) + boutons.length) % boutons.length]; choisir(n.dataset.onglet); n.focus(); } }, boutons);
      corps.replaceChildren(liste, panneaux.membres, panneaux.liens);
      choisir(ongletPartage);
    });
  }

  // Le résultat de /diff, traduit en calque pour le schéma : + ajouté, ~ modifié. Ce qui a disparu n'est plus sur le schéma : il est listé.
  const NOMS_CHAMPS = { nom: 'nom', sous_titre: 'sous-titre', couche: 'couche', hote: 'hôte', icone: 'icône', position: 'position', port: 'port', raison: 'rôle', categorie: 'catégorie', statut: 'statut', proto: 'protocole', interne: 'appel interne', revu: 'revue' };
  function calqueDiff(r, P) {
    const D = r.differences, nom = id => ((P.N || []).find(n => n.id === id) || {}).l || id, lib = k => { const [s, t] = k.split('>'); return nom(s) + ' → ' + nom(t); };
    const dire = c => Object.entries(c || {}).map(([k, v]) => k === 'position' ? 'déplacée' : (NOMS_CHAMPS[k] || k) + ' : ' + (v[0] == null || v[0] === '' ? '∅' : v[0]) + ' → ' + (v[1] == null || v[1] === '' ? '∅' : v[1])).join(' · ').slice(0, 90);
    const spec = { genre: 'Changements', titre: 'Version ' + r.a.numero + ' → version ' + r.b.numero, sous: D.resume, cartes: {}, flux: {}, aide: 'Sur le schéma : + ajouté, ~ modifié. Les cartes et les flux supprimés ne sont plus dessinés : ils sont listés ici.' };
    D.cartes.ajoutes.forEach(c => { spec.cartes[c.id] = '+'; }); D.cartes.modifies.forEach(c => { spec.cartes[c.id] = '~'; }); D.fiches.modifiees.forEach(k => { if (!spec.cartes[k]) spec.cartes[k] = '~'; });
    D.flux.ajoutes.forEach(f => { spec.flux[f.flux] = '+'; }); D.flux.modifies.forEach(f => { spec.flux[f.flux] = '~'; });
    const fichesSeules = D.fiches.modifiees.filter(k => !D.cartes.ajoutes.some(c => c.id === k) && !D.cartes.modifies.some(c => c.id === k) && (P.N || []).some(n => n.id === k));
    spec.listes = [
      { titre: 'Cartes ajoutées', lignes: D.cartes.ajoutes.map(c => ({ carte: c.id, signe: '+', texte: c.nom || c.id })) },
      { titre: 'Cartes modifiées', lignes: D.cartes.modifies.map(c => ({ carte: c.id, signe: '~', texte: c.nom || c.id, detail: dire(c.champs) })).concat(fichesSeules.map(k => ({ carte: k, signe: '~', texte: nom(k), detail: 'fiche' }))) },
      { titre: 'Cartes supprimées', lignes: D.cartes.supprimes.map(c => ({ signe: '−', texte: c.nom || c.id })) },
      { titre: 'Flux ajoutés', lignes: D.flux.ajoutes.map(f => ({ flux: f.flux, signe: '+', texte: lib(f.flux), detail: f.port })) },
      { titre: 'Flux modifiés', lignes: D.flux.modifies.map(f => ({ flux: f.flux, signe: '~', texte: lib(f.flux), detail: dire(f.champs) })) },
      { titre: 'Flux supprimés', lignes: D.flux.supprimes.map(f => ({ signe: '−', texte: lib(f.flux), detail: f.port })) },
      { titre: 'Points ouverts', lignes: D.ecarts.ajoutes.map(t => ({ signe: '+', texte: t })).concat(D.ecarts.clos.map(t => ({ signe: '✓', texte: t, detail: 'clos' })), D.ecarts.rouverts.map(t => ({ signe: '↺', texte: t, detail: 'rouvert' })), D.ecarts.supprimes.map(t => ({ signe: '−', texte: t }))) }];
    return spec;
  }

  // Dérive : le dernier dépôt de journaux comparé au schéma, l'historique, et comment automatiser le dépôt.
  function dialogueDerive(diag, peutEcrire) {
    dialogue('Dérive de « ' + diag.nom + ' »', async (corps, rafraichir, d) => {
      let r; try { r = await api('GET', `/api/diagrammes/${diag.id}/derive`); } catch (x) { corps.replaceChildren(h('p', { class: 'aerr' }, x.message)); return; }
      const der = r.dernier, bloc = (titre, L, dire) => L && L.length ? h('div', { 'data-derive': titre }, h('h3', null, titre + ' · ' + L.length), h('ul', null, L.map(f => h('li', null, dire(f))))) : null;
      const flux = f => f.source + ' → ' + f.destination + (f.ports ? ' · ' + f.ports : '');
      const adresse = location.origin + '/api/diagrammes/' + diag.id + '/derive';
      const commande = 'curl -sS -X POST ' + adresse + ' \\\n  -H "Authorization: Bearer $ATLAS_JETON" -H "Content-Type: application/json" \\\n  --data "$(jq -Rs \'{csv: .}\' journaux.csv)"';
      corps.replaceChildren(
        h('p', { class: 'm' }, 'Un script dépose régulièrement un export de journaux. Atlas le compare au schéma et garde le résultat, jamais le fichier.'),
        der ? h('p', { id: 'deriveEtat' }, h('b', null, der.derive ? '⚠ Dérive détectée' : '✓ Pas de dérive'), ' · dépôt du ' + dateFr(der.cree_le) + ' · ' + der.lignes + ' ligne' + (der.lignes > 1 ? 's' : '') + ' · ' + (der.source === 'journaux' ? 'journaux' : 'règles pare-feu') + (der.agent ? ' · par ' + der.agent : der.depose_par ? ' · par ' + der.depose_par : ''))
          : h('p', { id: 'deriveEtat' }, 'Aucun dépôt pour ce diagramme.'),
        der ? bloc('Vus sur le terrain, absents du schéma', der.hors_schema, flux) : null,
        der ? bloc('Fermés sur le schéma, encore vus', der.ouverts_a_tort, flux) : null,
        der ? bloc('Dessinés, mais refusés sur le terrain', der.refuses, flux) : null,
        der ? bloc('En service sur le schéma, jamais vus', der.sans_regle, flux) : null,
        der && der.non_reconnues && der.non_reconnues.length ? h('p', { class: 'm' }, 'Noms non reconnus : ' + der.non_reconnues.join(', ') + '.') : null,
        der && der.version !== diag.version ? h('p', { class: 'm' }, 'Ce dépôt a été comparé à la version ' + der.version + ' ; le schéma en est à la version ' + diag.version + '.') : null,
        r.historique.length > 1 ? h('div', { id: 'deriveHistorique' }, h('h3', null, 'Derniers dépôts'), h('ul', null, r.historique.slice(0, 10).map(x => h('li', null, dateFr(x.cree_le) + ' · ' + (x.derive ? '⚠ ' + (x.resume.hors_schema + x.resume.ouverts_a_tort + x.resume.refuses) + ' écart(s)' : '✓ conforme'))))) : null,
        h('details', { id: 'deriveAide' }, h('summary', null, 'Automatiser le dépôt'),
          h('p', { class: 'm' }, 'Créez un jeton d’accès en écriture (menu du compte), gardez-le dans la variable ATLAS_JETON de votre script, puis planifiez cette commande :'),
          h('pre', { class: 'code', id: 'deriveCommande', tabIndex: 0 }, commande),
          h('p', { class: 'm' }, 'Pare-feu FortiGate, OPNsense ou pfSense : le script tools/atlas-parefeu.mjs du dépôt Atlas lit ses règles par son API et les dépose ici. Le serveur Atlas ne contacte jamais le pare-feu.'),
          h('pre', { class: 'code', id: 'deriveParefeu', tabIndex: 0 }, 'PAREFEU_TYPE=fortigate PAREFEU_URL=https://pare-feu.interne PAREFEU_CLE=… \\\n  ATLAS_URL=' + location.origin + ' ATLAS_DIAGRAMME=' + diag.id + ' ATLAS_JETON=… \\\n  node atlas-parefeu.mjs'),
          h('p', { class: 'm' }, 'CSV : source ; destination ; port ; protocole ; action. Pour être prévenu, ajoutez un webhook « Dérive détectée » dans les paramètres du projet : il ne sonne que si l’écart change.')));
    });
  }

  function dialogueVersions(diag, peutEcrire) {
    dialogue('Historique de « ' + diag.nom + ' »', async corps => {
      const { versions } = await api('GET', `/api/diagrammes/${diag.id}/versions`);
      corps.replaceChildren(h('p', { class: 'm' }, 'Chaque enregistrement garde une version. Restaurer une version en crée une nouvelle : rien n’est effacé.'),
        ...versions.map((v, i) => h('div', { class: 'aligne' },
          h('span', { class: 'g' }, 'Version ' + v.numero + (i === 0 ? ' (actuelle)' : ''), h('div', { class: 'm' }, `${dateFr(v.cree_le)}${v.auteur ? ' · ' + v.auteur : ''}${v.commentaire ? ' · ' + v.commentaire : ''}`)),
          (i > 0 || v.numero > 1) && window.__arch && window.__arch.marquer ? h('button', { class: 'abtn', type: 'button', 'data-diff': v.numero, title: i === 0 ? 'Montrer sur le schéma ce que cette version a changé' : 'Montrer sur le schéma ce qui a changé depuis la version ' + v.numero,
            onclick: async ev => { const a = i === 0 ? v.numero - 1 : v.numero; let r; try { r = await api('GET', `/api/diagrammes/${diag.id}/diff?a=${a}&b=${versions[0].numero}`); } catch (x) { alert('Comparaison impossible. ' + x.message); return; }
              ev.target.closest('dialog').close(); window.__arch.marquer(calqueDiff(r, window.__arch.P)); } }, i === 0 ? 'Voir ses changements' : 'Comparer à l’actuelle') : null,
          peutEcrire && i > 0 ? h('button', { class: 'abtn', type: 'button', onclick: async () => { if (!confirm('Restaurer la version ' + v.numero + ' ?')) return; await api('POST', `/api/diagrammes/${diag.id}/versions/${v.numero}/restaurer`); location.reload(); } }, 'Restaurer') : null)));
    });
  }

  // Comptes (administrateur) : création avec une durée de validité, liste, prolongation, désactivation, remise à zéro du second facteur.
  const jourIso = d => { const z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
  const dansJours = n => jourIso(new Date(Date.now() + n * 86400000));
  const jourFr = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR'); };
  // Choix de la validité : sans limite, une durée courante, ou une date précise.
  function champValidite(valeur) {
    const date = h('input', { type: 'date', name: 'expireLe', min: dansJours(1), value: valeur || '', 'aria-label': 'Date de fin de validité', hidden: !valeur });
    const choix = h('select', { 'aria-label': 'Durée de validité', onchange: () => { const v = choix.value; date.hidden = v !== 'date'; date.required = v === 'date'; date.value = v === '' ? '' : v === 'date' ? (date.value || dansJours(30)) : dansJours(+v); } },
      [['', 'Sans limite'], ['7', '7 jours'], ['30', '30 jours'], ['90', '90 jours'], ['365', '1 an'], ['date', 'Jusqu’à une date…']].map(([v, l]) => h('option', { value: v, selected: valeur ? v === 'date' : v === '' }, l)));
    return h('label', null, 'Validité du compte', h('span', { class: 'aactions', style: 'margin:0' }, choix, date));
  }
  // Diagrammes du projet : renommer sur place, monter, descendre.
  function dialogueDiagrammes(vue, courantId) {
    let change = false;
    const d = dialogue('Diagrammes de « ' + vue.projet.nom + ' »', async (corps, rafraichir) => {
      const liste = vue.diagrammes, etat = h('p', { class: 'aok', role: 'status', id: 'messageDiagrammes' });
      const dire = t => { const o = document.getElementById('messageDiagrammes'); if (o) o.textContent = t; };
      const deplacer = async (i, pas) => {
        const j = i + pas; if (j < 0 || j >= liste.length) return;
        const essai = liste.slice(); [essai[i], essai[j]] = [essai[j], essai[i]];
        try { await api('PUT', `/api/projets/${vue.projet.id}/diagrammes/ordre`, { ordre: essai.map(x => x.id) }); } catch (x) { return alert('Ordre non modifié.\n' + x.message); }
        const bouge = liste[i]; liste.splice(0, liste.length, ...essai); change = true;
        await rafraichir(); dire('« ' + bouge.nom + ' » est maintenant en position ' + (j + 1) + ' sur ' + liste.length + '.');
        const b = document.querySelector(`#listeDiagrammes [data-diagramme="${bouge.id}"] [data-sens="${pas}"]`); if (b && !b.disabled) b.focus(); else { const a = document.querySelector(`#listeDiagrammes [data-diagramme="${bouge.id}"] [data-sens="${-pas}"]`); if (a) a.focus(); }
      };
      corps.replaceChildren(
        h('p', { class: 'm' }, 'L’ordre est celui du sélecteur de diagramme. Le nom s’enregistre quand vous quittez le champ. « Dupliquer » crée une copie à adapter. « Pare-feu » compare le schéma à un export de règles.'), etat,
        h('div', { class: 'aactions', style: 'margin:0 0 8px' }, h('button', { class: 'abtn', type: 'button', id: 'btnActifs', onclick: () => dialogueActifs(vue.projet) }, 'Référentiel du projet')),
        h('ol', { id: 'listeDiagrammes', style: 'list-style:none;margin:0;padding:0' }, liste.map((g, i) => {
          const nom = h('input', { value: g.nom, maxLength: 120, required: true, 'aria-label': 'Nom du diagramme ' + (i + 1), style: 'flex:1;min-width:160px',
            onkeydown: ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); } if (ev.key === 'Escape' && ev.target.value !== g.nom) { ev.stopPropagation(); ev.preventDefault(); ev.target.value = g.nom; } },
            onchange: async ev => { const v = ev.target.value.trim(); if (!v || v === g.nom) { ev.target.value = g.nom; return; }
              try { const r = await api('PATCH', `/api/diagrammes/${g.id}`, { nom: v }); g.nom = r.diagramme.nom; change = true; dire('Diagramme renommé : « ' + g.nom + ' ».'); } catch (x) { ev.target.value = g.nom; alert('Nom non modifié.\n' + x.message); } } });
          return h('li', { class: 'aligne', 'data-diagramme': g.id }, h('span', { class: 'm', style: 'width:22px;font-family:var(--f-mono)' }, String(i + 1).padStart(2, '0')), nom,
            g.id === courantId ? h('span', { class: 'tag' }, 'ouvert') : null,
            h('button', { class: 'abtn', type: 'button', 'data-sens': '-1', 'aria-label': 'Monter « ' + g.nom + ' »', title: 'Monter', disabled: i === 0, onclick: () => deplacer(i, -1) }, '↑'),
            h('button', { class: 'abtn', type: 'button', 'data-sens': '1', 'aria-label': 'Descendre « ' + g.nom + ' »', title: 'Descendre', disabled: i === liste.length - 1, onclick: () => deplacer(i, 1) }, '↓'),
            h('button', { class: 'abtn', type: 'button', 'data-action': 'dupliquer', 'aria-label': 'Dupliquer « ' + g.nom + ' »', title: 'Créer une copie de ce diagramme dans le projet', onclick: async () => { try { const r = await api('POST', `/api/diagrammes/${g.id}/copie`, {}); liste.push({ id: r.diagramme.id, nom: r.diagramme.nom }); change = true; await rafraichir(); dire('Copie créée : « ' + r.diagramme.nom + ' ».'); } catch (x) { alert('Diagramme non dupliqué.\n' + x.message); } } }, 'Dupliquer'),
            h('button', { class: 'abtn', type: 'button', 'data-action': 'parefeu', 'aria-label': 'Comparer « ' + g.nom + ' » au pare-feu', title: 'Comparer ce diagramme à un export de règles pare-feu ou de journaux', onclick: () => dialogueParefeu(g) }, 'Pare-feu'));
        })));
    });
    // À la fermeture, le sélecteur de diagramme est redessiné avec les nouveaux noms et le nouvel ordre.
    d.addEventListener('close', () => { if (change) location.reload(); });
  }

  // ---------- Pare-feu : le schéma face aux règles ou aux journaux ----------
  // Le JSON de l'API d'un pare-feu se colle tel quel : le serveur reconnaît sa forme.
  const FORMAT_PAREFEU = { fortigate: 'Export FortiGate', opnsense: 'Export OPNsense', pfsense: 'Export pfSense' };
  function dialogueParefeu(diag) {
    let change = false;
    const d = dialogue('« ' + diag.nom + ' » face au pare-feu', async corps => {
      const zone = h('textarea', { id: 'pfCsv', rows: 7, spellcheck: false, 'aria-label': 'Règles ou journaux, en CSV ou en JSON du pare-feu', placeholder: 'source;destination;port;protocole;action\nPORTAIL;API;443;tcp;allow', style: 'width:100%;font-family:var(--f-mono);font-size:12px' });
      const fichier = h('input', { type: 'file', id: 'pfFichier', accept: '.csv,.txt,.tsv,.json,text/csv,text/plain,application/json', 'aria-label': 'Fichier CSV ou JSON', onchange: async ev => { const f = ev.target.files[0]; if (!f) return; if (f.size > 500000) { alert('Fichier trop lourd : 500 ko au plus.'); ev.target.value = ''; return; } zone.value = await f.text(); } });
      const origine = h('select', { id: 'pfOrigine', 'aria-label': 'Origine du fichier' }, h('option', { value: 'parefeu' }, 'Règles du pare-feu'), h('option', { value: 'journaux' }, 'Journaux de connexions'));
      const etat = h('p', { class: 'aok', role: 'status', id: 'pfEtat' }), resultat = h('div', { id: 'pfResultat' });
      const bloc = (titre, signe, liste, f) => liste && liste.length ? h('section', { style: 'margin:10px 0' }, h('h3', { style: 'font-size:13px;margin:0 0 4px' }, signe + ' ' + titre + ' (' + liste.length + ')'), h('ul', { style: 'margin:0;padding-left:18px;font-size:13px' }, liste.slice(0, 40).map(x => h('li', null, f(x))), liste.length > 40 ? h('li', { class: 'm' }, '… et ' + (liste.length - 40) + ' autres') : null)) : null;
      const flux = x => x.source + ' → ' + x.destination + (x.ports ? ' · ' + x.ports : '') + (x.statut ? ' · ' + x.statut : '');
      const comparer = async () => {
        if (!zone.value.trim()) { etat.textContent = 'Collez des règles ou choisissez un fichier.'; zone.focus(); return; }
        etat.textContent = 'Comparaison…'; resultat.replaceChildren();
        let r; try { r = await api('POST', `/api/diagrammes/${diag.id}/regles/comparaison`, { csv: zone.value, origine: origine.value }); } catch (x) { etat.textContent = 'Comparaison impossible. ' + x.message; return; }
        const R = r.resume, J = r.origine === 'journaux';
        // Export natif d'un pare-feu : on dit ce qui a été reconnu, et ce qui a été laissé de côté.
        const lu = FORMAT_PAREFEU[r.format] ? h('p', { class: 'm', id: 'pfFormat' }, FORMAT_PAREFEU[r.format] + (r.desactivees ? ' : ' + r.desactivees + ' règle(s) désactivée(s) ignorée(s).' : ' reconnu.')) : null;
        etat.textContent = `${r.lignes} ligne(s) lue(s), ${r.regles} règle(s) après regroupement. ${R.confirmes} flux confirmé(s), ${R.sans_regle + R.refuses + R.ouverts_a_tort + R.deja_ouverts + R.hors_schema} écart(s).`;
        const cases = r.propositions.map((o, i) => { const c = h('input', { type: 'checkbox', id: 'pfProp' + i, checked: true }); return { o, c, li: h('li', { style: 'list-style:none' }, c, ' ', h('label', { for: 'pfProp' + i }, o.op === 'ajouter_flux' ? 'Ajouter le flux ' + o.source + ' → ' + o.cible + (o.port ? ' · ' + o.port : '') + ', « à confirmer »' : 'Point ouvert : ' + o.texte)) }; });
        const appliquer = h('button', { class: 'abtn principal', type: 'button', id: 'pfAppliquer', onclick: async () => {
          const ops = cases.filter(x => x.c.checked).map(x => x.o); if (!ops.length) { etat.textContent = 'Rien de coché.'; return; }
          try { const v = await api('POST', `/api/diagrammes/${diag.id}/retouches`, { operations: ops, commentaire: J ? 'Écarts relevés dans les journaux' : 'Écarts relevés sur le pare-feu' }); change = true; appliquer.disabled = true; etat.textContent = v.proposition ? 'Proposition déposée : un éditeur doit l’accepter.' : ops.length + ' retouche(s) enregistrée(s). Aucun statut n’a été changé.'; } catch (x) { etat.textContent = 'Retouches non enregistrées. ' + x.message; } } }, 'Appliquer ce qui est coché');
        resultat.replaceChildren(
          lu,
          bloc(J ? 'Jamais vus dans les journaux' : 'En service, sans règle', '✕', r.sans_regle, x => flux(x) + (x.ports_manquants ? ' — manque : ' + x.ports_manquants : '')),
          bloc('Refusés', '⛔', r.refuses, x => flux(x) + ' — ' + x.regle),
          bloc(J ? 'Fermés sur le schéma, encore vus' : 'Fermés sur le schéma, encore autorisés', '⚠', r.ouverts_a_tort, flux),
          bloc(J ? 'Pas encore en service, déjà vus' : 'Pas encore en service, déjà autorisés', '◔', r.deja_ouverts, flux),
          bloc('Hors schéma', '＋', r.hors_schema, x => x.source + ' → ' + x.destination + ' · ' + x.ports + (x.protocole !== 'tous' ? ' · ' + x.protocole : '')),
          bloc('Confirmés', '✓', r.confirmes, flux),
          bloc('Extrémités non reconnues', '？', r.non_reconnues, x => x),
          bloc('Lignes écartées', '–', r.ignorees, x => 'Ligne ' + x.ligne + ' : ' + x.raison),
          cases.length ? h('section', { style: 'margin:12px 0' }, h('h3', { style: 'font-size:13px;margin:0 0 4px' }, 'Retouches proposées'), h('p', { class: 'm' }, 'Aucune ne change un statut. Un flux hors schéma entre « à confirmer » ; le reste devient un point ouvert.'), h('ul', { style: 'margin:0;padding:0;font-size:13px' }, cases.map(x => x.li)), h('div', { class: 'aactions', style: 'margin:8px 0 0' }, appliquer)) : null,
          h('p', { class: 'm' }, r.limites));
      };
      corps.replaceChildren(
        h('p', { class: 'm' }, 'Une ligne par règle : source, destination, port, protocole, action. Une extrémité est reconnue par l’identifiant ou le nom d’une carte, ou par une adresse écrite dans son sous-titre ou sa fiche. Rien n’est envoyé ailleurs qu’à cette instance.'),
        h('div', { class: 'aligne' }, origine, fichier), zone,
        h('div', { class: 'aactions', style: 'margin:8px 0' }, h('button', { class: 'abtn principal', type: 'button', id: 'pfComparer', onclick: comparer }, 'Comparer')), etat, resultat);
    });
    d.addEventListener('close', () => { if (change) location.reload(); });
  }
  function dialogueActifs(projet) {
    dialogue('Référentiel de « ' + projet.nom + ' »', async corps => {
      const r = await api('GET', `/api/projets/${projet.id}/actifs`);
      corps.replaceChildren(
        h('p', { class: 'm' }, `${r.actifs.length} carte(s) dans ${r.diagrammes} diagramme(s), dont ${r.communs} présente(s) dans plusieurs. Une carte est reconnue d’un diagramme à l’autre par son identifiant.`),
        h('h3', { style: 'font-size:13px;margin:10px 0 4px' }, r.incoherences.length ? '⚠ À accorder (' + r.incoherences.length + ')' : '✓ Rien à accorder'),
        r.incoherences.length ? h('ul', { id: 'listeIncoherences', style: 'margin:0;padding-left:18px;font-size:13px' }, r.incoherences.map(i => h('li', null, i.texte, h('span', { class: 'm' }, ' — ' + [...new Set(i.diagrammes.map(x => x.nom))].join(', '))))) : null,
        h('h3', { style: 'font-size:13px;margin:12px 0 4px' }, 'Cartes'),
        h('table', { id: 'tableActifs', style: 'width:100%;font-size:13px;border-collapse:collapse' }, h('thead', null, h('tr', null, ['Identifiant', 'Nom', 'Couche', 'Diagrammes'].map(t => h('th', { scope: 'col', style: 'text-align:left;padding:2px 6px' }, t)))),
          h('tbody', null, r.actifs.map(a => h('tr', null, h('td', { style: 'padding:2px 6px;font-family:var(--f-mono)' }, a.id), h('td', { style: 'padding:2px 6px' }, a.noms.join(' / ')), h('td', { style: 'padding:2px 6px' }, a.couches.join(' / ')), h('td', { style: 'padding:2px 6px' }, a.diagrammes.map(x => x.nom).join(', ')))))));
    });
  }

  let compteOuvert = null;
  // Plafonds d'un compte : chaque ligne dit la consommation en chiffres et en mots, jamais par la seule couleur.
  const QUOTAS = [
    { cle: 'projets', libelle: 'Projets créés' },
    { cle: 'diagrammes', libelle: 'Diagrammes dans votre plus gros projet' },
    { cle: 'mo', libelle: 'Espace utilisé, historique compris', unite: 'Mo' },
    { cle: 'assistant', libelle: 'Messages à l’assistant aujourd’hui' },
  ];
  const nombreFr = n => String(n).replace('.', ',');
  const niveauQuota = (u, p) => p <= 0 || u >= p ? 'plein' : u / p >= 0.8 ? 'presque' : 'ok';
  // Les plafonds atteints ou presque, pour un avertissement.
  const quotasSerres = q => !q || q.illimite || !q.plafonds ? [] : QUOTAS.filter(x => niveauQuota(q.usage[x.cle], q.plafonds[x.cle]) !== 'ok');
  function blocQuotas(q, id) {
    if (!q) return null;
    if (q.illimite) return h('p', { class: 'm', id }, 'Compte administrateur : aucun plafond.');
    return h('div', { class: 'aquotas', id }, QUOTAS.map(x => {
      const u = q.usage[x.cle], p = q.plafonds[x.cle], niv = niveauQuota(u, p);
      return h('div', { class: 'aquota ' + niv, 'data-quota': x.cle },
        h('div', { class: 'aquota-t' }, h('span', null, x.libelle), h('b', null, nombreFr(u) + ' / ' + nombreFr(p) + (x.unite ? ' ' : ''), x.unite ? h('span', null, x.unite) : null),
          niv !== 'ok' ? h('span', { class: 'tag ' + (niv === 'plein' ? 'dng' : 'warn') }, niv === 'plein' ? 'Plein' : 'Presque plein') : null),
        h('progress', { max: Math.max(p, 1), value: Math.min(u, Math.max(p, 1)), 'aria-label': x.libelle }));
    }));
  }
  // Avertissement sur « Mes projets » quand un plafond est atteint ou presque.
  async function avertirQuotas(zone, u) {
    let q; try { q = await api('GET', '/api/moi/quotas'); } catch (x) { return; }
    const serres = quotasSerres(q); if (!serres.length || !zone.isConnected) return;
    const plein = serres.some(x => niveauQuota(q.usage[x.cle], q.plafonds[x.cle]) === 'plein');
    zone.replaceChildren(h('div', { class: 'aavert', role: 'status' },
      h('b', null, plein ? 'Un plafond de votre compte est atteint.' : 'Vous approchez des plafonds de votre compte.'), ' ',
      h('span', null, serres.map(x => x.libelle).join(' · ')), ' ',
      h('button', { class: 'abtn', type: 'button', onclick: () => dialogueMonCompte(u) }, 'Voir mes plafonds')));
  }

  function dialogueComptes() {
    dialogue('Comptes', async (corps, rafraichir) => {
      const { comptes, courriel, plafondsParDefaut } = await api('GET', '/api/comptes');
      const moi = (await api('GET', '/api/session')).utilisateur.id;
      const ok = h('p', { class: 'aok', role: 'status', id: 'messageComptes' });
      const dire = t => { const o = document.getElementById('messageComptes'); if (o) o.textContent = t; };
      const etat = c => c.en_attente ? (c.email_verifie ? 'Adresse confirmée, à valider' : 'Adresse non confirmée') : !c.actif ? 'Désactivé' : c.expire ? 'Expiré le ' + jourFr(c.expire_le) : c.expire_le ? 'Valide jusqu’au ' + jourFr(c.expire_le) : 'Sans limite';
      const ligne = c => {
        const resume = h('div', { class: 'g' }, h('b', null, c.nom), c.admin ? h('span', { class: 'tag pri', style: 'margin-left:6px' }, 'Administrateur') : null, c.en_attente ? h('span', { class: 'tag warn', style: 'margin-left:6px' }, 'En attente') : null,
          h('div', { class: 'm' }, c.email + ' · ' + etat(c) + ' · double authentification ' + (c.a2f ? 'activée' : 'à configurer')),
          c.quotas && !c.quotas.illimite ? h('div', { class: 'm', 'data-conso': c.email }, 'Projets ' + c.quotas.usage.projets + '/' + c.quotas.plafonds.projets + ' · ' + nombreFr(c.quotas.usage.mo) + '/' + c.quotas.plafonds.mo + ' Mo · assistant ' + c.quotas.usage.assistant + '/' + c.quotas.plafonds.assistant,
            quotasSerres(c.quotas).length ? h('span', { class: 'tag warn', style: 'margin-left:6px' }, 'Plafond proche') : null) : null);
        if (c.id === moi) return h('div', { class: 'aligne', 'data-compte': c.email }, resume, h('span', { class: 'm' }, 'Votre compte'));
        const agir = async (fn, echec, reussite) => { try { await fn(); compteOuvert = c.id; await rafraichir(); if (reussite) dire(reussite); } catch (x) { alert(echec + '\n' + x.message); } };
        const date = h('input', { type: 'date', min: dansJours(1), value: c.expire_le && !c.expire ? jourIso(new Date(c.expire_le)) : '', 'aria-label': 'Fin de validité de ' + c.nom });
        const mdp = h('input', { type: 'text', minLength: 10, maxLength: 200, autocomplete: 'off', 'aria-label': 'Mot de passe provisoire de ' + c.nom, placeholder: '10 caractères au moins' });
        const supprimer = async () => {
          if (!confirm('Supprimer le compte de ' + c.nom + ' (' + c.email + ') ?\nC’est définitif. Ses jetons d’accès et ses sessions disparaissent.')) return;
          try { await api('DELETE', `/api/comptes/${c.id}`); }
          catch (x) {
            const projets = x.details && x.details.projets;
            if (x.statut !== 409 || !projets) return alert('Compte non supprimé.\n' + x.message);
            if (!confirm(c.nom + ' est le seul propriétaire de :\n· ' + projets.join('\n· ') + '\n\nReprendre ces projets à votre nom, puis supprimer le compte ?')) return;
            try { await api('DELETE', `/api/comptes/${c.id}?projets=reprendre`); } catch (y) { return alert('Compte non supprimé.\n' + y.message); }
          }
          compteOuvert = null; await rafraichir(); dire('Compte de ' + c.email + ' supprimé.');
        };
        return h('details', { class: 'acompte', 'data-compte': c.email, open: compteOuvert === c.id, ontoggle: ev => { if (ev.target.open) compteOuvert = c.id; else if (compteOuvert === c.id) compteOuvert = null; } },
          h('summary', { class: 'aligne' }, resume),
          h('div', { class: 'agerer' },
            c.en_attente ? h('div', { class: 'rang' }, h('span', { class: 'm' }, c.email_verifie ? 'Cette personne a créé son compte et confirmé son adresse.' : 'Cette personne a créé son compte. Son adresse n’est pas confirmée : la valider, c’est en répondre.'),
              h('button', { class: 'abtn principal', type: 'button', 'data-action': 'valider', onclick: () => agir(() => api('PATCH', `/api/comptes/${c.id}`, { valide: true }), 'Compte non validé.', 'Compte de ' + c.email + ' validé.' + (courriel ? ' Un message l’en informe.' : '')) }, 'Valider le compte'),
              h('button', { class: 'abtn danger', type: 'button', 'data-action': 'refuser', onclick: supprimer }, 'Refuser')) : null,
            !c.en_attente && courriel ? h('div', { class: 'rang' }, h('span', { class: 'm' }, 'La personne choisit elle-même son nouveau mot de passe.'),
              h('button', { class: 'abtn', type: 'button', 'data-action': 'lien-mdp', onclick: () => agir(() => api('POST', `/api/comptes/${c.id}/reinitialisation`), 'Lien non envoyé.', 'Lien de réinitialisation envoyé à ' + c.email + '. Il vaut une heure.') }, 'Envoyer un lien de réinitialisation')) : null,
            h('div', { class: 'rang' }, h('label', null, 'Fin de validité', date),
              h('button', { class: 'abtn', type: 'button', title: 'Appliquer cette date. Vide : sans limite.', onclick: () => agir(() => api('PATCH', `/api/comptes/${c.id}`, { expireLe: date.value || null }), 'Validité non modifiée.') }, 'Fixer la validité'),
              h('button', { class: 'abtn', type: 'button', onclick: () => agir(() => api('PATCH', `/api/comptes/${c.id}`, { actif: !c.actif }), 'Compte non modifié.') }, c.actif ? 'Désactiver' : 'Réactiver')),
            h('div', { class: 'rang' }, h('label', null, 'Mot de passe provisoire', mdp),
              h('button', { class: 'abtn', type: 'button', 'data-action': 'mdp', title: 'La personne sera déconnectée. Transmettez-lui ce mot de passe par un canal sûr.', onclick: () => { if (mdp.value.length < 10) return alert('Mot de passe : 10 caractères au moins.'); agir(() => api('POST', `/api/comptes/${c.id}/mot-de-passe`, { motDePasse: mdp.value }), 'Mot de passe non modifié.', 'Mot de passe de ' + c.email + ' remplacé. Ses sessions sont fermées.'); } }, 'Fixer le mot de passe')),
            c.quotas && !c.quotas.illimite ? (() => {
              // Plafonds de cette personne : vide, la valeur de l'instance (indiquée en grisé).
              const champs = QUOTAS.map(x => h('label', { class: 'aplafond' }, x.libelle + (x.unite ? ' (' + x.unite + ')' : ''),
                h('input', { type: 'number', min: 0, max: 100000, step: 1, inputMode: 'numeric', 'data-plafond': x.cle, value: c.quotas.personnalises[x.cle] ?? '', placeholder: String(plafondsParDefaut[x.cle]), 'aria-describedby': 'aidePlafonds-' + c.id })));
              const lire = () => Object.fromEntries(champs.map(l => { const i = l.querySelector('input'); return [i.dataset.plafond, i.value === '' ? null : Number(i.value)]; }));
              return h('div', { class: 'rang aplafonds', 'data-plafonds': c.email },
                h('span', { class: 'm', id: 'aidePlafonds-' + c.id }, 'Plafonds de ce compte. Vide : la valeur de l’instance, en grisé.'),
                blocQuotas(c.quotas), ...champs,
                h('button', { class: 'abtn', type: 'button', 'data-action': 'plafonds', onclick: () => agir(() => api('PATCH', `/api/comptes/${c.id}`, { plafonds: lire() }), 'Plafonds non modifiés.', 'Plafonds de ' + c.email + ' enregistrés.') }, 'Enregistrer les plafonds'),
                h('button', { class: 'abtn', type: 'button', onclick: () => agir(() => api('PATCH', `/api/comptes/${c.id}`, { plafonds: null }), 'Plafonds non modifiés.', 'Plafonds de ' + c.email + ' revenus aux valeurs de l’instance.') }, 'Valeurs de l’instance'));
            })() : null,
            h('div', { class: 'rang' },
              h('button', { class: 'abtn', type: 'button', 'data-action': 'admin', onclick: () => { if (confirm(c.admin ? 'Retirer le rôle d’administrateur à ' + c.nom + ' ?' : 'Rendre ' + c.nom + ' administrateur ?\nIl pourra créer, modifier et supprimer tous les comptes.')) agir(() => api('PATCH', `/api/comptes/${c.id}`, { admin: !c.admin }), 'Rôle non modifié.'); } }, c.admin ? 'Retirer le rôle d’administrateur' : 'Rendre administrateur'),
              c.a2f ? h('button', { class: 'abtn', type: 'button', title: 'Téléphone perdu : la personne configurera de nouveau son second facteur à la prochaine connexion.', onclick: () => { if (confirm('Réinitialiser la double authentification de ' + c.nom + ' ?\nSes sessions seront fermées. Elle la configurera de nouveau à sa prochaine connexion.')) agir(() => api('POST', `/api/comptes/${c.id}/a2f/reinitialiser`), 'Réinitialisation impossible.'); } }, 'Réinitialiser la 2FA') : null,
              h('button', { class: 'abtn danger', type: 'button', 'data-action': 'supprimer', onclick: supprimer }, 'Supprimer le compte'))));
      };
      corps.replaceChildren(
        h('h3', null, 'Créer un compte'),
        h('p', { class: 'm' }, 'La personne se connectera avec cette adresse et ce mot de passe, puis configurera sa double authentification. Transmettez le mot de passe par un canal sûr.'),
        formulaire([
          champ('Nom', 'nom', { maxLength: 80 }), champ('Adresse e-mail', 'email', { type: 'email', autocomplete: 'off' }),
          champ('Mot de passe provisoire (10 caractères au moins)', 'motDePasse', { type: 'text', minLength: 10, autocomplete: 'off' }),
          champValidite(),
        ], 'Créer le compte', async v => { const r = await api('POST', '/api/comptes', Object.assign(v, { expireLe: v.expireLe || null })); await rafraichir(); dire('Compte créé pour ' + r.utilisateur.email + (r.utilisateur.expire_le ? ', valide jusqu’au ' + jourFr(r.utilisateur.expire_le) + '.' : ', sans limite de validité.')); }), ok,
        h('h3', null, comptes.length + ' compte' + (comptes.length > 1 ? 's' : '') + (comptes.some(c => c.en_attente) ? ' · ' + comptes.filter(c => c.en_attente).length + ' en attente de validation' : '')),
        h('div', { id: 'listeComptes' }, comptes.map(ligne)));
    });
  }

  // Mon compte : changer son mot de passe, refaire ses codes de secours.
  function dialogueMonCompte(u) {
    dialogue('Mon compte', async corps => {
      const zoneCodes = h('div', { id: 'zoneCodes', role: 'status' });
      let quotas = null; try { quotas = await api('GET', '/api/moi/quotas'); } catch (x) {}
      corps.replaceChildren(
        h('p', { class: 'm' }, u.nom + ' · ' + u.email),
        quotas ? h('h3', null, 'Vos plafonds') : null,
        quotas && !quotas.illimite ? h('p', { class: 'm' }, 'Au-delà, Atlas refuse de créer ou d’enregistrer, sans rien perdre. Pour plus de place, écrivez à un administrateur.') : null,
        blocQuotas(quotas, 'mesQuotas'),
        h('h3', null, 'Changer de mot de passe'),
        formulaire([
          champ('Mot de passe actuel', 'actuel', { type: 'password', autocomplete: 'current-password' }),
          champ('Nouveau mot de passe (10 caractères au moins)', 'nouveau', { type: 'password', minLength: 10, autocomplete: 'new-password' }),
        ], 'Changer le mot de passe', async (v, f) => { await api('POST', '/api/moi/mot-de-passe', v); const o = document.getElementById('messageMdp'); if (o) o.textContent = 'Mot de passe changé. Vos autres appareils sont déconnectés.'; corps.querySelectorAll('input[type=password]').forEach(i => { i.value = ''; }); }),
        h('p', { class: 'aok', role: 'status', id: 'messageMdp' }),
        h('h3', null, 'Codes de secours'),
        h('p', { class: 'm' }, 'Dix nouveaux codes remplacent les anciens. Il faut un code de votre application d’authentification.'),
        formulaire([champ('Code à 6 chiffres', 'code', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 8, id: 'codeRenouveler' })], 'Refaire mes codes de secours', async v => {
          const r = await api('POST', '/api/moi/codes-secours', v);
          zoneCodes.replaceChildren(h('p', { class: 'aok' }, 'Notez ces codes maintenant : ils ne seront plus affichés.'), h('ul', { class: 'acodes', id: 'nouveauxCodes' }, r.codes.map(k => h('li', null, k))),
            h('button', { class: 'abtn', type: 'button', onclick: ev => navigator.clipboard.writeText(r.codes.join('\n')).then(() => { ev.target.textContent = '✓ Copiés'; }).catch(() => {}) }, 'Copier les codes'));
          const k = document.getElementById('codeRenouveler'); if (k) k.value = '';
        }), zoneCodes);
    });
  }

  // ---------- Affichage d'un projet par le moteur ----------
  function lancerMoteur(projets, serveur) {
    window.PROJETS = projets;
    window.AtlasServeur = serveur;
    montrerMoteur(true);
    const e = $('aecran'); if (e) e.remove();
    appliquerTheme(false);
    demarrerMoteur();
    if (!serveur.partage) setTimeout(montrerReperes, 500);
  }

  // ---------- En direct : présence, modification en cours, enregistrements des autres ----------
  let direct = null;
  function fermerDirect() { if (!direct) return; clearInterval(direct.veille); if (direct.flux) direct.flux.close(); window.removeEventListener('hashchange', direct.surHash); direct = null; const a = $('avisDirect'); if (a) a.remove(); }
  function avisDirect(texte, action, libelle) {
    let a = $('avisDirect');
    if (!a) { a = h('div', { class: 'avisdirect', id: 'avisDirect', role: 'status' }); document.body.appendChild(a); }
    a.replaceChildren(h('span', null, texte), action ? h('button', { class: 'abtn principal', type: 'button', onclick: action }, libelle) : null,
      h('button', { class: 'abtn', type: 'button', 'aria-label': 'Fermer ce message', onclick: () => a.remove() }, 'Fermer'));
  }
  function suivreDirect(u, vue, serveur, idInitial) {
    fermerDirect();
    if (!window.EventSource) return;
    const d = direct = { flux: null, cid: null, did: null, presents: [], edition: false, veille: 0, surHash: null };
    const enEdition = () => !!$('btnEnregistrer');
    const courant = () => { const P = serveur.courant, k = P && (P._parent || P.slug); return vue.diagrammes.some(x => x.id === k) ? k : idInitial; };
    const autres = () => { const par = new Map(); d.presents.filter(p => p.id !== u.id).forEach(p => { const e = par.get(p.id) || { nom: p.nom, edition: false }; e.edition = e.edition || p.edition; par.set(p.id, e); }); return [...par.values()]; };
    d.dessiner = () => {
      const zone = $('presence'); if (!zone) return;
      const L = autres();
      zone.setAttribute('aria-label', L.length ? 'Aussi sur ce diagramme : ' + L.map(p => p.nom + (p.edition ? ' (modifie)' : '')).join(', ') : 'Vous êtes seul sur ce diagramme');
      zone.replaceChildren(...L.slice(0, 5).map(p => h('span', { class: 'rond' + (p.edition ? ' edite' : ''), title: p.nom + (p.edition ? ' modifie ce diagramme' : ' consulte ce diagramme') }, initiales(p.nom))),
        ...(L.length > 5 ? [h('span', { class: 'rond', title: L.slice(5).map(p => p.nom).join(', ') }, '+' + (L.length - 5))] : []));
    };
    const direEtat = () => { if (d.cid && d.did) fetch(`/api/diagrammes/${d.did}/direct/etat`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cid: d.cid, edition: d.edition }) }).catch(() => {}); };
    function brancher(did) {
      if (d.flux) d.flux.close();
      d.did = did; d.cid = null; d.presents = []; d.dessiner();
      const f = d.flux = new EventSource(`/api/diagrammes/${did}/direct`);
      const lire = (nom, fn) => f.addEventListener(nom, ev => { if (direct !== d || d.flux !== f) return; let v = {}; try { v = JSON.parse(ev.data); } catch (x) {} fn(v); });
      lire('bonjour', v => { d.cid = v.cid; d.edition = enEdition(); if (d.edition) direEtat(); });
      lire('presence', v => {
        const avant = autres().filter(p => p.edition).map(p => p.nom);
        d.presents = v.presents || []; d.dessiner();
        const arrive = autres().filter(p => p.edition && !avant.includes(p.nom)).map(p => p.nom);
        if (arrive.length && enEdition()) avisDirect(arrive.join(', ') + (arrive.length > 1 ? ' modifient' : ' modifie') + ' aussi ce diagramme. Le premier enregistrement l’emporte : l’autre devra recharger.');
      });
      lire('version', v => {
        const g = vue.diagrammes.find(x => x.id === did);
        if (!g || !(v.version > g.version)) return; // c'est mon propre enregistrement
        const quoi = (v.par === u.id ? 'Vous avez' : v.auteur + ' a') + ' enregistré la version ' + v.version + (v.par === u.id ? ' dans une autre fenêtre.' : '.');
        if (enEdition()) avisDirect(quoi + ' Vos modifications partent de l’ancienne : votre enregistrement sera refusé.', () => location.reload(), 'Recharger');
        else { try { sessionStorage.setItem('atlas.direct', quoi + ' Le schéma a été mis à jour.'); } catch (x) {} location.reload(); }
      });
      lire('supprime', v => { if (v.par === u.id) return; alert(v.auteur + ' a supprimé ce diagramme.'); aller('projet/' + vue.projet.id); });
    }
    // Le moteur change de diagramme et de mode sans recharger la page : on suit les deux.
    d.veille = setInterval(() => { if (direct !== d) return; const e = enEdition(); if (e !== d.edition) { d.edition = e; direEtat(); } }, 1200);
    d.surHash = () => setTimeout(() => { if (direct === d && courant() !== d.did) brancher(courant()); }, 300);
    window.addEventListener('hashchange', d.surHash);
    window.addEventListener('pagehide', fermerDirect, { once: true });
    brancher(idInitial);
    try { const m = sessionStorage.getItem('atlas.direct'); if (m) { sessionStorage.removeItem('atlas.direct'); avisDirect(m); } } catch (x) {}
  }

  async function ouvrirDiagramme(u, id) {
    const { diagramme } = await api('GET', `/api/diagrammes/${id}`);
    const vue = await api('GET', `/api/projets/${diagramme.projet_id}?contenu=1`);
    const role = vue.projet.role, peutEcrire = role !== 'lecteur';
    poserFiligrane(u, vue.projet);
    let nbPropositions = 0, derive = null;
    try { derive = (await api('GET', `/api/diagrammes/${id}/derive`)).dernier; } catch (x) {}
    if (peutEcrire) { try { nbPropositions = (await api('GET', `/api/diagrammes/${id}/propositions`)).propositions.length; } catch (x) {} }
    const courantDe = P => vue.diagrammes.find(d => d.id === ((P && (P._parent || P.slug)) || id)) || diagramme;
    const serveur = {
      role, peutEcrire, projet: vue.projet, courant: null,
      enregistrerImport: async (projet, rapport, avertissements, fichier) => { apercuImport({ projet, rapport, avertissements }, fichier, { projetId: vue.projet.id }); },
      async supprimer(P) {
        const d = courantDe(P);
        if (!confirm('Supprimer le diagramme « ' + d.nom + ' » et son historique ?')) return;
        await api('DELETE', `/api/diagrammes/${d.id}`);
        aller('projet/' + vue.projet.id);
      },
      // Enregistre le contenu d'un diagramme. Le serveur refuse (409) si quelqu'un d'autre a enregistré entre-temps.
      async enregistrer(diagrammeId, contenu, commentaire) {
        const d = vue.diagrammes.find(x => x.id === diagrammeId);
        const r = await api('PUT', `/api/diagrammes/${diagrammeId}`, { contenu, version: d.version, commentaire: commentaire || '' });
        d.version = r.diagramme.version;
        return r.diagramme;
      },
    };
    // Commentaires épinglés : chargés avec le diagramme, affichés dans le panneau de la carte ou du flux choisi.
    serveur.notes = {
      liste: [], did: null, tous: false,
      // Le moteur est relancé à chaque modification : on ne relit le serveur que si le diagramme change.
      comptes() { const c = { cartes: {}, flux: {} }; this.liste.filter(k => !k.resolu && !k.orphelin).forEach(k => { const o = k.cible_type === 'carte' ? c.cartes : k.cible_type === 'flux' ? c.flux : null; if (o) o[k.cible] = (o[k.cible] || 0) + 1; }); return c; },
      async charger(P) { const d = courantDe(P); if (this.did === d.id) return; this.did = d.id; this.liste = []; try { this.liste = (await api('GET', `/api/diagrammes/${d.id}/commentaires?tous=1`)).commentaires; } catch (x) {} if (this.did === d.id) this.poser(); },
      poser() { if (window.__arch && window.__arch.poserNotes) window.__arch.poserNotes(this.comptes()); },
      panneau(p, P, quoi) {
        if (!this.did || P._parent) return;
        const moi = this, cible = quoi.noeud || quoi.flux || '', type = quoi.noeud ? 'carte' : quoi.flux ? 'flux' : 'diagramme';
        const miens = this.liste.filter(k => type === 'diagramme' ? (k.cible_type === 'diagramme' || k.orphelin) : (k.cible_type === type && k.cible === cible)), ouverts = miens.filter(k => !k.resolu), vus = this.tous ? miens : ouverts;
        const agir = async (fn, redonner) => { try { await fn(); } catch (x) { alert(x.message); return; } moi.poser(); if (redonner) { const e = document.querySelector(redonner); if (e) e.focus(); } };
        const zone = h('textarea', { id: 'noteTexte', rows: 2, maxLength: 1000, 'aria-label': 'Nouveau commentaire', placeholder: type === 'diagramme' ? 'Une remarque sur ce diagramme…' : type === 'carte' ? 'Une remarque sur cette carte…' : 'Une remarque sur ce flux…' });
        const envoyer = () => { const t = zone.value.trim(); if (!t) { zone.focus(); return; } agir(async () => { const r = await api('POST', `/api/diagrammes/${moi.did}/commentaires`, { cible, texte: t }); moi.liste.push(r.commentaire); }, '#noteTexte'); };
        zone.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); envoyer(); } ev.stopPropagation(); });
        const ligne = k => h('li', { class: 'note' + (k.resolu ? ' resolue' : ''), 'data-note': k.id },
          h('div', { class: 'ntete' }, h('b', null, k.auteur), k.agent ? h('span', { class: 'tag' }, 'agent · ' + k.agent) : null, k.resolu ? h('span', { class: 'tag ok' }, '✓ résolu') : null, k.orphelin ? h('span', { class: 'tag warn', title: 'La carte ou le flux commenté n’existe plus dans ce diagramme' }, 'cible disparue : ' + k.cible) : null, h('time', { datetime: k.cree_le }, dateFr(k.cree_le))),
          h('p', null, k.texte),
          k.a_moi || peutEcrire ? h('div', { class: 'nact' },
            h('button', { class: 'abtn', type: 'button', 'data-resoudre': k.id, onclick: () => agir(async () => { const r = await api('PATCH', `/api/commentaires/${k.id}`, { resolu: !k.resolu }); Object.assign(k, r.commentaire); }, '#noteTexte') }, k.resolu ? 'Rouvrir' : 'Résoudre'),
            h('button', { class: 'abtn', type: 'button', 'data-supprimer': k.id, onclick: () => { if (!confirm('Supprimer ce commentaire ?')) return; agir(async () => { await api('DELETE', `/api/commentaires/${k.id}`); moi.liste = moi.liste.filter(x => x.id !== k.id); }, '#noteTexte'); } }, 'Supprimer')) : null);
        const bloc = h('section', { class: 'notes', id: 'blocNotes', 'aria-labelledby': 'titreNotes' },
          h('h3', { id: 'titreNotes' }, 'Commentaires' + (ouverts.length ? ' · ' + ouverts.length : '')),
          vus.length ? h('ul', null, vus.map(ligne)) : h('p', { class: 'nvide' }, miens.length ? 'Tous les commentaires sont résolus.' : type === 'diagramme' ? 'Aucun commentaire sur ce diagramme. Choisissez une carte ou un flux pour en épingler un dessus.' : 'Aucun commentaire ici.'),
          miens.length > ouverts.length ? h('button', { class: 'abtn', type: 'button', id: 'notesTous', 'aria-pressed': String(this.tous), onclick: () => { moi.tous = !moi.tous; moi.poser(); } }, this.tous ? 'Masquer les résolus' : 'Voir les ' + (miens.length - ouverts.length) + ' résolu' + (miens.length - ouverts.length > 1 ? 's' : '')) : null,
          zone, h('div', { class: 'nact' }, h('span', { class: 'm' }, 'Ctrl Entrée envoie'), h('button', { class: 'tool actif', type: 'button', id: 'noteEnvoyer', onclick: envoyer }, 'Commenter')));
        p.appendChild(bloc);
      },
    };
    if (barre) { barre.remove(); barre = null; }
    serveur.chrome = () => poserChrome({
      accueil: '#projets',
      historique: () => dialogueVersions(courantDe(serveur.courant), peutEcrire),
      fil: [h('a', { class: 'tool fantome', href: '#projets' }, 'Projets'), chevron(), role === 'proprietaire'
        ? h('button', { class: 'tool fantome pnom', type: 'button', id: 'nomProjet', title: 'Renommer le projet', onclick: ev => dialogueProjet(vue.projet, () => { ev.target.textContent = vue.projet.nom; }) }, vue.projet.nom)
        : h('span', { class: 'pnom', id: 'nomProjet' }, vue.projet.nom), chevron()],
      actions: [h('span', { class: 'presence', id: 'presence', role: 'img', 'aria-label': 'Vous êtes seul sur ce diagramme' }), peutEcrire ? null : h('span', { class: 'tag', id: 'lectureSeule' }, 'Lecture seule'),
        peutEcrire && nbPropositions ? h('button', { class: 'abtn', type: 'button', id: 'abtnPropositions', title: 'Modifications proposées par un agent, à accepter ou refuser', onclick: () => dialoguePropositions(courantDe(serveur.courant || null)) }, nbPropositions + ' proposition' + (nbPropositions > 1 ? 's' : '')) : null,
        derive && derive.derive ? h('button', { class: 'abtn', type: 'button', id: 'abtnDerive', title: 'Le dernier dépôt de journaux montre des écarts avec ce schéma', onclick: () => dialogueDerive(courantDe(serveur.courant), peutEcrire) }, '⚠ Dérive · ' + (derive.resume.hors_schema + derive.resume.ouverts_a_tort + derive.resume.refuses)) : null,
        peutEcrire ? h('button', { class: 'ibtn', type: 'button', id: 'abtnDiagrammes', title: 'Diagrammes du projet : renommer, ordonner', 'aria-label': 'Diagrammes du projet : renommer, ordonner', onclick: () => dialogueDiagrammes(vue, courantDe(serveur.courant).id) }, icone('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>')) : null,
        h('button', { class: 'ibtn', type: 'button', id: 'abtnVersions', title: 'Historique des versions', 'aria-label': 'Historique des versions', onclick: () => dialogueVersions(courantDe(serveur.courant), peutEcrire) }, icone('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>')),
        h('button', { class: 'tool', type: 'button', id: 'abtnPartage', onclick: () => dialoguePartage(vue.projet, courantDe(serveur.courant)) }, icone('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>'), role === 'proprietaire' ? 'Partager' : 'Membres')],
      compte: [menuCompte(u, role)],
    });
    const chrome = serveur.chrome; serveur.chrome = () => { chrome(); if (direct && direct.dessiner) direct.dessiner(); };
    lancerMoteur(vue.diagrammes.map(d => versProjet(d, role)), serveur);
    suivreDirect(u, vue, serveur, id);
  }

  async function ouvrirPartage(jeton) {
    let vue;
    const adresse = '/api/partage/' + encodeURIComponent(jeton), cle = 'atlas.partage.' + jeton.slice(0, 12);
    // Lien protégé : le mot de passe saisi est gardé pour cet onglet, le temps de la visite.
    const garde = () => { try { return sessionStorage.getItem(cle); } catch (x) { return null; } };
    const demander = message => new Promise(suite => {
      poserBarre();
      const champMdp = h('input', { name: 'motDePasse', id: 'mdpPartage', type: 'password', required: true, autocomplete: 'off' });
      const err = h('div', { class: 'aerr', role: 'alert' }, message || '');
      const bouton = h('button', { class: 'abtn principal', type: 'submit' }, 'Ouvrir');
      ecran(h('h1', null, 'Lien protégé'), h('p', { class: 'sous' }, 'La personne qui vous a envoyé ce lien l’a protégé par un mot de passe.'),
        h('form', { class: 'aform', style: 'max-width:340px', onsubmit: async ev => { ev.preventDefault(); bouton.disabled = true; err.textContent = '';
          try { const v = await api('POST', adresse, { motDePasse: champMdp.value }); try { sessionStorage.setItem(cle, champMdp.value); } catch (x) {} suite(v); }
          catch (x) { err.textContent = x.message; bouton.disabled = false; champMdp.select(); } } },
          h('label', null, 'Mot de passe du lien', champMdp), err, bouton));
      champMdp.focus();
    });
    try { vue = garde() != null ? await api('POST', adresse, { motDePasse: garde() }) : await api('GET', adresse); }
    catch (x) {
      if (x.statut === 401 && x.details && x.details.motDePasse) { try { sessionStorage.removeItem(cle); } catch (y) {} vue = await demander(''); }
      else if (x.statut === 429) { poserBarre(); ecran(h('h1', null, 'Lien protégé'), h('p', { class: 'aerr' }, x.message)); return; }
    }
    if (!vue) { poserBarre(); ecran(h('h1', null, 'Lien de partage indisponible'), h('p', { class: 'sous' }, 'Ce lien est invalide, expiré ou a été révoqué. Demandez-en un nouveau à la personne qui vous l’a envoyé.')); return; }
    if (!vue.diagrammes.length) { poserBarre(); ecran(h('h1', null, vue.projet.nom), h('p', { class: 'sous' }, 'Ce projet ne contient pas encore de diagramme.')); return; }
    if (barre) { barre.remove(); barre = null; }
    // Le lien peut demander de jouer une simulation à l'arrivée : on ouvre son diagramme, puis on la lance.
    if (vue.lecture && !location.hash) history.replaceState(null, '', location.pathname + location.search + '#' + vue.lecture.diagramme);
    if (vue.lecture) setTimeout(() => { const A = window.__arch; if (A && A.P && A.P.slug === vue.lecture.diagramme && A.P.SCN && A.P.SCN[vue.lecture.simulation] && !A.ST.sel && !A.ST.selE) A.jouerScenario(vue.lecture.simulation); }, 600);
    lancerMoteur(vue.diagrammes.map(d => versProjet(d, 'lecteur')), { role: 'lecteur', peutEcrire: false, partage: true, projet: vue.projet, courant: null, enregistrerImport: async () => {}, supprimer: async () => {},
      chrome: () => poserChrome({ fil: [h('span', { class: 'pnom' }, vue.projet.nom), chevron()], actions: [h('span', { class: 'tag', id: 'lectureSeule' }, 'Lien de partage · lecture seule')] }) });
  }

  // Démonstration publique : le projet fictif, en lecture seule, sans compte. Adresse : /?demo, suivie d'une vue (#demo/architecture/physique).
  function ouvrirDemo() {
    if (!DEMO) { poserBarre(); ecran(h('h1', null, 'Démonstration indisponible'), h('p', { class: 'sous' }, 'Cette instance ne fournit pas de projet de démonstration.')); return; }
    if (barre) { barre.remove(); barre = null; }
    if (!location.hash) history.replaceState(null, '', location.pathname + location.search + '#demo');
    const projet = Object.assign(JSON.parse(DEMO), { _serveur: { id: 'demo', version: 0, role: 'lecteur' } });
    lancerMoteur([projet], { role: 'lecteur', peutEcrire: false, partage: true, demo: true, projet: { nom: 'Démonstration' }, courant: null, enregistrerImport: async () => {}, supprimer: async () => {},
      chrome: () => poserChrome({ fil: [h('span', { class: 'pnom' }, 'Démonstration'), chevron()], actions: [h('span', { class: 'tag', id: 'lectureSeule' }, 'Démonstration · lecture seule'), h('a', { class: 'abtn principal', id: 'demoCompte', href: '/' }, 'Créer un compte')] }) });
  }

  async function demarrerAvecServeur(etat) {
    versionAtlas = etat.version || '';
    if (etat.depot) depotAtlas = etat.depot;
    document.head.appendChild(h('style', null, STYLE));
    const jeton = new URLSearchParams(location.search).get('partage');
    if (jeton) return ouvrirPartage(jeton);
    if (new URLSearchParams(location.search).has('demo')) return ouvrirDemo();
    window.PROJETS = [];
    let u = null;
    let a2f = 'ok';
    let support = null, assistantActif = false;
    try { const r = await api('GET', '/api/session'); u = r.utilisateur; a2f = r.a2f || 'ok'; support = r.support || null; assistantActif = r.assistant === true; } catch (x) { if (x.statut !== 401) throw x; }
    // Tant que le moteur ne tourne pas, c'est ce fichier qui suit les changements d'adresse.
    const suivre = () => window.addEventListener('hashchange', () => location.reload());
    const liens = new URLSearchParams(location.search);
    if (!u && (liens.has('confirmer') || liens.has('reinitialiser'))) { suivre(); return ecranLienCourriel(etat, liens); }
    if (!u) { suivre(); return ecranConnexion(etat); }
    // Mot de passe accepté, second facteur encore à fournir : rien d'autre n'est accessible.
    if (a2f !== 'ok') { suivre(); return a2f === 'configurer' ? ecranA2fConfigurer(u) : ecranA2fVerifier(u); }
    const demande = new URLSearchParams(location.search);
    if (demande.get('autoriser') === '1') return ecranAutoriser(u, demande);
    poserSupport(u, support);
    if (assistantActif) poserAssistant(u);
    const chemin = decodeURIComponent(location.hash.slice(1)).split('?')[0].split('/');
    const premier = chemin[0].split('~')[0];
    try {
      if (UUID.test(premier)) return await ouvrirDiagramme(u, premier);
      if (chemin[0] === 'projet' && UUID.test(chemin[1] || '')) {
        const vue = await api('GET', `/api/projets/${chemin[1]}`);
        if (vue.diagrammes.length) { history.replaceState(null, '', '#' + vue.diagrammes[0].id); return await ouvrirDiagramme(u, vue.diagrammes[0].id); }
        suivre(); return ecranProjetVide(u, vue);
      }
      if (chemin[0] === 'agents') { suivre(); return await ecranAgents(u); }
      if (chemin[0] === 'tableau') { suivre(); return await ecranTableau(u); }
      if (chemin[0] === 'aide') { suivre(); return await ecranAide(u); }
      suivre(); return await ecranProjets(u);
    } catch (x) {
      if (x.statut === 401 || (x.details && x.details.a2f)) return location.reload();
      suivre(); history.replaceState(null, '', '#projets');
      return ecranProjets(u, x.statut === 404 ? 'Ce projet ou ce diagramme est introuvable, ou vous n’y avez pas accès.' : x.message);
    }
  }

  async function demarrer() {
    // Fichier ouvert directement : pas de serveur, le moteur démarre tout de suite.
    if (location.protocol === 'file:') return demarrerMoteur();
    let etat = null;
    try {
      const r = await fetch('/api/etat', { credentials: 'same-origin' });
      if (r.ok && /json/.test(r.headers.get('content-type') || '')) etat = await r.json();
    } catch (x) {}
    if (!etat || typeof etat.initialise !== 'boolean') return demarrerMoteur(); // hébergement statique
    try { await demarrerAvecServeur(etat); }
    catch (x) { poserBarre(); ecran(h('h1', null, 'Atlas est indisponible'), h('p', { class: 'aerr' }, x.message)); }
  }

  window.AtlasClient = { demarrer };
})();
