# Génère tests/fixtures/matrice-exemple.xlsx (données fictives). Usage : python3 tests/fixtures/generer.py
import openpyxl, os
wb = openpyxl.Workbook()
z = wb.active; z.title = 'Zones'
z.append(['Zones (exemple fictif)']); z.append([])
z.append(['Zone', 'Nom', 'Site', 'Hôte', 'Contenu', 'Confiance / exposition'])
for r in [
 ['Z-WEB', 'Portail patients', 'Centre de données', 'SRV-FRONT-01', 'Portail web, API de rendez-vous', 'Publié sur Internet par le pare-feu applicatif'],
 ['Z-APP', 'Dossier médical', 'Centre de données', 'SRV-APP-01', 'Application du dossier médical', 'Aucune entrée depuis Internet'],
 ['Z-DATA', 'Bases de données', 'Centre de données', 'SRV-DATA-01', 'PostgreSQL, sauvegardes locales', 'Joignable depuis Z-APP uniquement'],
 ['Z-ADM', 'Administration', 'Centre de données', 'SRV-ADM-01', 'Bastion, annuaire', 'Entrée par VPN'],
 ['Z-LABO', 'Laboratoire', 'Site annexe', 'SRV-LABO-01', 'Automates et serveur de résultats', 'Tunnel vers le centre de données'],
 ['EXT-PAT', 'Patients', 'Internet', '—', 'Navigateurs et mobiles', 'Non fiable'],
 ['EXT-ADM', 'Administrateurs nomades', 'Internet', '—', 'Postes des administrateurs', 'VPN avec double authentification'],
]: z.append(r)
f = wb.create_sheet('Flux')
f.append(['Matrice des flux (exemple fictif)']); f.append(['Sens = initiateur de la connexion.']); f.append([])
f.append(['ID', 'Plan', 'Source (zone)', 'Source', 'Destination (zone)', 'Destination', 'Port(s)', 'Protocole', 'Application', 'Statut', 'Remarque'])
for r in [
 ['D01', 'DATA', 'EXT-PAT', 'Patient', 'Z-WEB', 'Portail web', 'TCP 443', 'HTTPS', 'Prise de rendez-vous', 'Conservé', ''],
 ['D02', 'DATA', 'Z-WEB', 'API de rendez-vous', 'Z-APP', 'Dossier médical', 'TCP 8443', 'HTTPS', 'Lecture des créneaux', 'Modifié', 'mTLS'],
 ['D03', 'DATA', 'Z-APP', 'Dossier médical', 'Z-DATA', 'PostgreSQL', 'TCP 5432', 'PostgreSQL TLS', 'Lecture et écriture des dossiers', 'Conservé', ''],
 ['D04', 'DATA', 'Z-LABO', 'Serveur de résultats', 'Z-APP', 'Dossier médical', 'TCP 8443', 'HTTPS', 'Dépôt des résultats <HL7>', 'Nouveau', 'Par le tunnel'],
 ['D05', 'DATA', 'Z-APP', 'Dossier médical', 'Z-APP', 'Moteur de règles', 'TCP 9000', 'HTTP', 'Appel local', 'Conservé', 'Même zone'],
 ['A01', 'ADM', 'EXT-ADM', 'Administrateur', 'Z-ADM', 'Bastion', 'UDP 500, 4500', 'IKEv2', 'VPN administrateur', 'Nouveau', ''],
 ['A02', 'ADM', 'Z-ADM', 'Bastion', 'Z-WEB / Z-APP', 'Serveurs', 'TCP 22', 'SSH', 'Administration', 'Nouveau', ''],
 ['A03', 'ADM', 'Z-ADM', 'Bastion', 'Z-DATA', 'PostgreSQL', 'TCP 22, 5432', 'SSH, PostgreSQL TLS', 'Administration des bases', 'Nouveau', ''],
 ['A04', 'ADM', 'Z-WEB, Z-APP', 'Applications', 'Z-ADM', 'Annuaire', 'TCP 636', 'LDAPS', 'Authentification', 'Conservé', ''],
 ['L01', 'LOG', 'Toutes zones', 'Serveurs', 'SOC', 'Collecteur', 'TCP 6514', 'Syslog TLS', 'Journaux', 'Nouveau', ''],
 ['B01', 'BKP', 'Z-DATA', 'PostgreSQL', '—', '—', '—', 'Support amovible', 'Sauvegarde hors ligne mensuelle', 'Nouveau', ''],
]: f.append(r)
v = wb.create_sheet('À vérifier')
v.append(['À vérifier']); v.append([]); v.append(['Point', 'Avec qui', 'Flux'])
v.append(['Le laboratoire peut-il passer par le tunnel ?', 'Réseau', 'D04'])
v.append(['Ports du VPN à valider', 'Sécurité', 'A01–A02'])
wb.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'matrice-exemple.xlsx'))
