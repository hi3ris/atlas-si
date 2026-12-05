-- Lien de partage : simulation jouée à l'arrivée du visiteur (facultatif).
alter table partages
  add column lecture_diagramme uuid references diagrammes(id) on delete set null,
  add column lecture_simulation text;
