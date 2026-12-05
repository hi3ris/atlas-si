/* Atlas — repères MITRE ATT&CK pour les simulations : tactiques et techniques courantes.
   Une étape cite des techniques dans « m » (ex. ["T1190", "T1566.001"]). Les noms sont ceux de MITRE, en anglais.
   Même fichier pour le site (window.AtlasAttack) et le serveur (require). Un identifiant bien formé mais absent d'ici reste accepté. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.AtlasAttack = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TACTIQUES = [['TA0043', 'Reconnaissance'], ['TA0042', 'Développement de ressources'], ['TA0001', 'Accès initial'], ['TA0002', 'Exécution'], ['TA0003', 'Persistance'], ['TA0004', 'Élévation de privilèges'], ['TA0005', 'Évasion des défenses'],
    ['TA0006', 'Accès aux identifiants'], ['TA0007', 'Découverte'], ['TA0008', 'Mouvement latéral'], ['TA0009', 'Collecte'], ['TA0011', 'Commande et contrôle'], ['TA0010', 'Exfiltration'], ['TA0040', 'Impact']].map(([id, nom]) => ({ id, nom }));
  // id → [nom, tactique principale]
  const T = {
    T1595: ['Active Scanning', 'TA0043'], T1592: ['Gather Victim Host Information', 'TA0043'], T1589: ['Gather Victim Identity Information', 'TA0043'], T1598: ['Phishing for Information', 'TA0043'],
    T1583: ['Acquire Infrastructure', 'TA0042'], T1586: ['Compromise Accounts', 'TA0042'], T1588: ['Obtain Capabilities', 'TA0042'],
    T1190: ['Exploit Public-Facing Application', 'TA0001'], T1133: ['External Remote Services', 'TA0001'], T1566: ['Phishing', 'TA0001'], 'T1566.001': ['Phishing: Spearphishing Attachment', 'TA0001'], 'T1566.002': ['Phishing: Spearphishing Link', 'TA0001'],
    T1078: ['Valid Accounts', 'TA0001'], T1195: ['Supply Chain Compromise', 'TA0001'], T1199: ['Trusted Relationship', 'TA0001'], T1189: ['Drive-by Compromise', 'TA0001'], T1091: ['Replication Through Removable Media', 'TA0001'],
    T1059: ['Command and Scripting Interpreter', 'TA0002'], 'T1059.001': ['Command and Scripting Interpreter: PowerShell', 'TA0002'], 'T1059.003': ['Command and Scripting Interpreter: Windows Command Shell', 'TA0002'], 'T1059.004': ['Command and Scripting Interpreter: Unix Shell', 'TA0002'],
    T1203: ['Exploitation for Client Execution', 'TA0002'], T1204: ['User Execution', 'TA0002'], T1053: ['Scheduled Task/Job', 'TA0002'], T1047: ['Windows Management Instrumentation', 'TA0002'], T1569: ['System Services', 'TA0002'],
    T1098: ['Account Manipulation', 'TA0003'], T1136: ['Create Account', 'TA0003'], T1543: ['Create or Modify System Process', 'TA0003'], T1547: ['Boot or Logon Autostart Execution', 'TA0003'], T1505: ['Server Software Component', 'TA0003'], 'T1505.003': ['Server Software Component: Web Shell', 'TA0003'], T1546: ['Event Triggered Execution', 'TA0003'],
    T1068: ['Exploitation for Privilege Escalation', 'TA0004'], T1548: ['Abuse Elevation Control Mechanism', 'TA0004'], T1055: ['Process Injection', 'TA0004'], T1134: ['Access Token Manipulation', 'TA0004'],
    T1070: ['Indicator Removal', 'TA0005'], T1562: ['Impair Defenses', 'TA0005'], T1027: ['Obfuscated Files or Information', 'TA0005'], T1036: ['Masquerading', 'TA0005'], T1218: ['System Binary Proxy Execution', 'TA0005'], T1112: ['Modify Registry', 'TA0005'], T1140: ['Deobfuscate/Decode Files or Information', 'TA0005'],
    T1110: ['Brute Force', 'TA0006'], T1003: ['OS Credential Dumping', 'TA0006'], T1555: ['Credentials from Password Stores', 'TA0006'], T1552: ['Unsecured Credentials', 'TA0006'], T1558: ['Steal or Forge Kerberos Tickets', 'TA0006'], 'T1558.003': ['Steal or Forge Kerberos Tickets: Kerberoasting', 'TA0006'],
    T1557: ['Adversary-in-the-Middle', 'TA0006'], T1056: ['Input Capture', 'TA0006'], T1539: ['Steal Web Session Cookie', 'TA0006'], T1528: ['Steal Application Access Token', 'TA0006'], T1621: ['Multi-Factor Authentication Request Generation', 'TA0006'],
    T1046: ['Network Service Discovery', 'TA0007'], T1018: ['Remote System Discovery', 'TA0007'], T1082: ['System Information Discovery', 'TA0007'], T1083: ['File and Directory Discovery', 'TA0007'], T1087: ['Account Discovery', 'TA0007'], T1069: ['Permission Groups Discovery', 'TA0007'],
    T1057: ['Process Discovery', 'TA0007'], T1016: ['System Network Configuration Discovery', 'TA0007'], T1049: ['System Network Connections Discovery', 'TA0007'], T1135: ['Network Share Discovery', 'TA0007'], T1482: ['Domain Trust Discovery', 'TA0007'],
    T1021: ['Remote Services', 'TA0008'], 'T1021.001': ['Remote Services: Remote Desktop Protocol', 'TA0008'], 'T1021.002': ['Remote Services: SMB/Windows Admin Shares', 'TA0008'], 'T1021.004': ['Remote Services: SSH', 'TA0008'], 'T1021.006': ['Remote Services: Windows Remote Management', 'TA0008'],
    T1210: ['Exploitation of Remote Services', 'TA0008'], T1570: ['Lateral Tool Transfer', 'TA0008'], T1550: ['Use Alternate Authentication Material', 'TA0008'], 'T1550.002': ['Use Alternate Authentication Material: Pass the Hash', 'TA0008'], T1563: ['Remote Service Session Hijacking', 'TA0008'],
    T1005: ['Data from Local System', 'TA0009'], T1039: ['Data from Network Shared Drive', 'TA0009'], T1213: ['Data from Information Repositories', 'TA0009'], T1114: ['Email Collection', 'TA0009'], T1560: ['Archive Collected Data', 'TA0009'], T1074: ['Data Staged', 'TA0009'], T1119: ['Automated Collection', 'TA0009'], T1530: ['Data from Cloud Storage', 'TA0009'],
    T1071: ['Application Layer Protocol', 'TA0011'], 'T1071.001': ['Application Layer Protocol: Web Protocols', 'TA0011'], 'T1071.004': ['Application Layer Protocol: DNS', 'TA0011'], T1105: ['Ingress Tool Transfer', 'TA0011'], T1572: ['Protocol Tunneling', 'TA0011'], T1090: ['Proxy', 'TA0011'],
    T1573: ['Encrypted Channel', 'TA0011'], T1219: ['Remote Access Software', 'TA0011'], T1095: ['Non-Application Layer Protocol', 'TA0011'], T1568: ['Dynamic Resolution', 'TA0011'], T1102: ['Web Service', 'TA0011'],
    T1041: ['Exfiltration Over C2 Channel', 'TA0010'], T1048: ['Exfiltration Over Alternative Protocol', 'TA0010'], T1567: ['Exfiltration Over Web Service', 'TA0010'], T1020: ['Automated Exfiltration', 'TA0010'], T1030: ['Data Transfer Size Limits', 'TA0010'],
    T1486: ['Data Encrypted for Impact', 'TA0040'], T1490: ['Inhibit System Recovery', 'TA0040'], T1485: ['Data Destruction', 'TA0040'], T1489: ['Service Stop', 'TA0040'], T1498: ['Network Denial of Service', 'TA0040'], T1499: ['Endpoint Denial of Service', 'TA0040'],
    T1491: ['Defacement', 'TA0040'], T1565: ['Data Manipulation', 'TA0040'], T1496: ['Resource Hijacking', 'TA0040'], T1529: ['System Shutdown/Reboot', 'TA0040'], T1531: ['Account Access Removal', 'TA0040']
  };
  const FORME = /^T\d{4}(\.\d{3})?$/;
  const valide = id => typeof id === 'string' && FORME.test(id);
  const nomTactique = id => (TACTIQUES.find(t => t.id === id) || {}).nom || '';
  // Une sous-technique inconnue reprend le nom et la tactique de sa technique.
  function lire(id) {
    if (!valide(id)) return null;
    const t = T[id] || T[id.slice(0, 5)] || null;
    return { id, nom: t ? t[0] : '', connue: !!T[id], tactique: t ? t[1] : '', tactiqueNom: t ? nomTactique(t[1]) : '', url: 'https://attack.mitre.org/techniques/' + id.replace('.', '/') + '/' };
  }
  // « T1190, t1566.001 ; T1190 » → ["T1190", "T1566.001"]. Rend aussi ce qui n'a pas été compris.
  function saisir(texte) {
    const mots = String(texte || '').split(/[\s,;]+/).filter(Boolean).map(x => x.toUpperCase());
    return { techniques: [...new Set(mots.filter(valide))], rejets: mots.filter(x => !valide(x)) };
  }
  // Tactiques touchées par une simulation, dans l'ordre de la matrice, avec les étapes et les techniques.
  function couverture(sc) {
    const par = {};
    ((sc && sc.steps) || []).forEach((st, i) => (Array.isArray(st.m) ? st.m : []).forEach(id => { const t = lire(id); if (!t) return; const k = t.tactique || 'autre'; par[k] = par[k] || { etapes: [], techniques: [] }; if (!par[k].etapes.includes(i + 1)) par[k].etapes.push(i + 1); if (!par[k].techniques.includes(id)) par[k].techniques.push(id); }));
    const liste = TACTIQUES.filter(t => par[t.id]).map(t => ({ id: t.id, nom: t.nom, ...par[t.id] }));
    if (par.autre) liste.push({ id: '', nom: 'Autre technique', ...par.autre });
    return { tactiques: liste, total: TACTIQUES.length, techniques: [...new Set(liste.flatMap(t => t.techniques))] };
  }
  return { TACTIQUES, TECHNIQUES: Object.keys(T), valide, lire, saisir, couverture };
});
