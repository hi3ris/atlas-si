-- Commentaires épinglés : une remarque posée sur une carte, un flux ou le diagramme entier.
-- Ils vivent à côté du contenu : commenter ne crée pas de version.
create table commentaires (
  id uuid primary key default gen_random_uuid(),
  diagramme_id uuid not null references diagrammes(id) on delete cascade,
  auteur_id uuid references utilisateurs(id) on delete set null,
  origine text,
  cible_type text not null check (cible_type in ('diagramme', 'carte', 'flux')),
  cible text not null default '',
  texte text not null,
  resolu boolean not null default false,
  resolu_le timestamptz,
  resolu_par uuid references utilisateurs(id) on delete set null,
  cree_le timestamptz not null default now()
);
create index commentaires_diagramme on commentaires(diagramme_id, cree_le);
