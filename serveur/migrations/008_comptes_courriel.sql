-- Inscription libre, mais sous contrôle : l'adresse est confirmée par courriel, puis un administrateur valide le compte.
-- Les comptes déjà là sont tenus pour confirmés et validés.
alter table utilisateurs
  add column email_verifie_le timestamptz,
  add column valide_le timestamptz;
update utilisateurs set email_verifie_le = cree_le, valide_le = cree_le;

-- Liens envoyés par courriel : confirmation d'adresse, réinitialisation du mot de passe.
-- Un seul usage, durée courte. Seule l'empreinte du jeton est stockée.
create table jetons_courriel (
  jeton_hash text primary key,
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  usage text not null check (usage in ('confirmation', 'reinitialisation')),
  expire_le timestamptz not null,
  utilise_le timestamptz,
  cree_le timestamptz not null default now()
);
create index jetons_courriel_utilisateur on jetons_courriel(utilisateur_id);
