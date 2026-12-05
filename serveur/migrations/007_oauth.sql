-- Connecteur MCP : autorisation OAuth 2.1 (code + PKCE) pour les applications qui parlent à /mcp.
-- Une application s'inscrit elle-même (client public, sans secret). La personne connectée lui accorde l'accès.
create table oauth_clients (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  redirections jsonb not null,
  cree_le timestamptz not null default now()
);

-- Code d'autorisation : cinq minutes, un seul usage. Seule son empreinte est stockée.
create table oauth_codes (
  code_hash text primary key,
  client_id uuid not null references oauth_clients(id) on delete cascade,
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  redirection text not null,
  defi text not null,
  ecriture boolean not null default false,
  projet_id uuid references projets(id) on delete cascade,
  expire_le timestamptz not null,
  utilise_le timestamptz,
  jeton_id uuid references jetons(id) on delete set null
);

-- L'accès accordé est un jeton d'accès comme les autres : mêmes bornes, même révocation.
-- Il porte en plus de quoi être renouvelé (empreinte du jeton de renouvellement).
alter table jetons
  add column oauth_client_id uuid references oauth_clients(id) on delete cascade,
  add column rafraichir_hash text unique,
  add column rafraichir_expire_le timestamptz;
