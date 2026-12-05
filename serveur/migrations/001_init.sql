-- Schéma initial : comptes, projets partagés, diagrammes versionnés, liens de partage publics, journal.
create table utilisateurs (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  nom text not null,
  mdp_hash text not null,
  admin boolean not null default false,
  actif boolean not null default true,
  cree_le timestamptz not null default now()
);

create table sessions (
  jeton_hash text primary key,
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  expire_le timestamptz not null,
  cree_le timestamptz not null default now()
);
create index sessions_utilisateur on sessions(utilisateur_id);

create table projets (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  description text not null default '',
  diffusion text not null default '',
  cree_par uuid references utilisateurs(id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create table membres (
  projet_id uuid not null references projets(id) on delete cascade,
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  role text not null check (role in ('proprietaire', 'editeur', 'lecteur')),
  ajoute_le timestamptz not null default now(),
  primary key (projet_id, utilisateur_id)
);
create index membres_utilisateur on membres(utilisateur_id);

create table diagrammes (
  id uuid primary key default gen_random_uuid(),
  projet_id uuid not null references projets(id) on delete cascade,
  nom text not null,
  type text not null default 'schema' check (type in ('schema')),
  position integer not null default 0,
  contenu jsonb not null,
  version integer not null default 1,
  maj_par uuid references utilisateurs(id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create index diagrammes_projet on diagrammes(projet_id, position);

create table versions (
  diagramme_id uuid not null references diagrammes(id) on delete cascade,
  numero integer not null,
  contenu jsonb not null,
  auteur_id uuid references utilisateurs(id) on delete set null,
  commentaire text not null default '',
  cree_le timestamptz not null default now(),
  primary key (diagramme_id, numero)
);

create table partages (
  id uuid primary key default gen_random_uuid(),
  jeton_hash text not null unique,
  projet_id uuid not null references projets(id) on delete cascade,
  diagramme_id uuid references diagrammes(id) on delete cascade,
  cree_par uuid references utilisateurs(id) on delete set null,
  expire_le timestamptz,
  revoque_le timestamptz,
  cree_le timestamptz not null default now()
);
create index partages_projet on partages(projet_id);

create table journal (
  id bigint generated always as identity primary key,
  utilisateur_id uuid references utilisateurs(id) on delete set null,
  projet_id uuid references projets(id) on delete cascade,
  action text not null,
  details jsonb not null default '{}',
  cree_le timestamptz not null default now()
);
create index journal_projet on journal(projet_id, cree_le desc);
