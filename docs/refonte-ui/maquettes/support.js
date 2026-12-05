/* Atlas — lecteur minimal des maquettes .dc.html (hors outil de design).
 * Ouvre une maquette directement dans un navigateur : <x-dc> est rendu avec
 * les {{trous}}, <sc-if>, <sc-for> et les événements onClick / onChange / onSubmit.
 * Les propriétés se passent dans l'adresse : Connexion.dc.html?etat=premier&sombre=true
 * Outil de documentation uniquement : ce n'est pas le code de l'application.
 */
(function () {
  'use strict';

  window.DCLogic = class DCLogic {
    constructor(props) { this.props = props || {}; this.state = null; }
    setState(patch) { this.state = Object.assign({}, this.state || {}, typeof patch === 'function' ? patch(this.state || {}) : patch); this.__render(); }
    forceUpdate() { this.__render(); }
  };

  function lookup(scope, path) {
    path = path.trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^(['"]).*\1$/.test(path)) return path.slice(1, -1);
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, scope);
  }
  var WHOLE = /^\s*\{\{([^}]+)\}\}\s*$/, ANY = /\{\{([^}]+)\}\}/g;
  function interp(str, scope) { return str.replace(ANY, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); }); }
  var EVENTS = { onclick: 'click', onchange: 'input', oninput: 'input', onsubmit: 'submit', onkeydown: 'keydown', onblur: 'focusout', onfocus: 'focusin' };
  var BOOL = { disabled: 1, checked: 1, required: 1, readonly: 1, hidden: 1, selected: 1 };

  function renderNode(src, scope, out) {
    if (src.nodeType === 3) { out.appendChild(document.createTextNode(interp(src.nodeValue, scope))); return; }
    if (src.nodeType !== 1) return;
    var tag = src.localName;
    if (tag === 'helmet') return;
    if (tag === 'sc-if') {
      var v = lookup(scope, (src.getAttribute('value') || '').replace(/^\s*\{\{|\}\}\s*$/g, ''));
      if (v) src.childNodes.forEach(function (c) { renderNode(c, scope, out); });
      return;
    }
    if (tag === 'sc-for') {
      var list = lookup(scope, (src.getAttribute('list') || '').replace(/^\s*\{\{|\}\}\s*$/g, '')) || [];
      var as = src.getAttribute('as') || 'item';
      list.forEach(function (item, i) {
        var s = Object.create(scope); s[as] = item; s.$index = i;
        src.childNodes.forEach(function (c) { renderNode(c, s, out); });
      });
      return;
    }
    var el = src.namespaceURI === 'http://www.w3.org/2000/svg' ? document.createElementNS(src.namespaceURI, src.localName) : document.createElement(tag);
    Array.prototype.forEach.call(src.attributes, function (a) {
      var name = a.name, val = a.value, m = WHOLE.exec(val);
      if (name.indexOf('hint-') === 0) return;
      if (EVENTS[name.toLowerCase()]) {
        var fn = m ? lookup(scope, m[1]) : null;
        if (typeof fn === 'function') el.addEventListener(EVENTS[name.toLowerCase()], function (e) { fn(e); });
        return;
      }
      if (m) {
        var raw = lookup(scope, m[1]);
        if (BOOL[name]) { if (raw) el.setAttribute(name, ''); return; }
        if (raw === undefined || raw === null || raw === false) return;
        el.setAttribute(name, String(raw));
        if (name === 'value') el.value = String(raw);
        return;
      }
      var s = interp(val, scope);
      el.setAttribute(name, s);
    });
    var kids = tag === 'template' ? src.content.childNodes : src.childNodes;
    kids.forEach(function (c) { renderNode(c, scope, el); });
    if (tag === 'textarea') el.value = el.textContent;
    out.appendChild(el);
  }

  function propsFromUrl(decl) {
    var p = {}, q = new URLSearchParams(location.search);
    Object.keys(decl || {}).forEach(function (k) { if (k[0] !== '$' && decl[k] && 'default' in decl[k]) p[k] = decl[k]['default']; });
    q.forEach(function (v, k) { p[k] = v === 'true' ? true : v === 'false' ? false : (/^-?\d+$/.test(v) ? Number(v) : v); });
    return p;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var host = document.querySelector('x-dc'), code = document.querySelector('script[data-dc-script]');
    if (!host || !code) return;
    var helmet = host.querySelector('helmet');
    if (helmet) helmet.querySelectorAll('style, link').forEach(function (n) { document.head.appendChild(n.cloneNode(true)); });
    var tpl = document.createElement('div');
    Array.prototype.slice.call(host.childNodes).forEach(function (c) { if (c.localName !== 'helmet') tpl.appendChild(c); });
    var decl = {}; try { decl = JSON.parse(code.getAttribute('data-props') || '{}'); } catch (e) {}
    var Component = new Function('DCLogic', code.textContent + '\nreturn Component;')(window.DCLogic);
    var inst = new Component(propsFromUrl(decl));
    inst.props = propsFromUrl(decl);
    var mount = document.createElement('div');
    host.replaceWith(mount);
    inst.__render = function () {
      var vals = inst.renderVals ? inst.renderVals() : {};
      var active = document.activeElement && document.activeElement.id;
      var frag = document.createDocumentFragment();
      tpl.childNodes.forEach(function (c) { renderNode(c, vals, frag); });
      mount.replaceChildren(frag);
      if (active) { var f = document.getElementById(active); if (f) { f.focus(); if (f.setSelectionRange && f.value) try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) {} } }
    };
    inst.__render();
    if (inst.componentDidMount) inst.componentDidMount();
    window.__dcPret = true;
  });
})();
