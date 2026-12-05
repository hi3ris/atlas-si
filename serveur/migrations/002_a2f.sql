-- Double authentification obligatoire : secret TOTP par utilisateur, codes de secours, session marquée une fois le code vérifié.
alter table utilisateurs
  add column a2f_secret text,
  add column a2f_active_le timestamptz,
  add column a2f_dernier_pas bigint not null default 0;

-- Les sessions ouvertes avant cette migration devront passer par le second facteur.
alter table sessions add column a2f boolean not null default false;

create table codes_secours (
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  code_hash text not null,
  utilise_le timestamptz,
  primary key (utilisateur_id, code_hash)
);
