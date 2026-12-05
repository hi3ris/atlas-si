-- Jeton « proposition seulement » : ses écritures ne modifient pas le diagramme, elles proposent.
-- Un propriétaire ou un éditeur accepte ou refuse, à partir des différences.
alter table jetons add column proposition boolean not null default false;
alter table oauth_codes add column proposition boolean not null default false;

create table propositions (
  id uuid primary key default gen_random_uuid(),
  diagramme_id uuid not null references diagrammes(id) on delete cascade,
  auteur_id uuid references utilisateurs(id) on delete set null,
  origine text not null,
  base_version integer not null,
  contenu jsonb not null,
  commentaire text not null default '',
  etat text not null default 'ouverte' check (etat in ('ouverte', 'acceptee', 'refusee')),
  cree_le timestamptz not null default now(),
  traite_le timestamptz,
  traite_par uuid references utilisateurs(id) on delete set null
);
create index propositions_ouvertes on propositions(diagramme_id) where etat = 'ouverte';
