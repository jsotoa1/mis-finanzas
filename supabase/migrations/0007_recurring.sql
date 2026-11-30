-- Mis Finanzas · pagos fijos (recurrencias) enlazados a planes y proyectos
alter table public.recurring_rules
  add column if not exists plan_id uuid references public.payment_plans(id) on delete set null,
  add column if not exists project_id uuid references public.projects(id) on delete set null,
  add column if not exists last_run date,
  add column if not exists note text;
create index if not exists recurring_rules_next on public.recurring_rules (workspace_id, active, next_date);
