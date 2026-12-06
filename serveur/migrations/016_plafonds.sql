-- Plafonds d'un compte : un administrateur peut les fixer par personne. Vide : les valeurs de l'instance.
alter table utilisateurs add column plafonds jsonb;
-- Messages à l'assistant, par compte et par jour (UTC). Le compteur survit aux redémarrages.
create table usage_assistant (
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  jour date not null default current_date,
  n integer not null default 0,
  primary key (utilisateur_id, jour)
);
