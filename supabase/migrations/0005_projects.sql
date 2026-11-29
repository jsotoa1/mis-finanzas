-- Cuadra · proyectos: cajas aparte del presupuesto personal (negocio, bien, fondo)
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  kind text not null default 'business' check (kind in ('business','asset','fund','other')),
  icon text,
  color text,
  note text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.projects enable row level security;
create policy "projects_select" on public.projects for select using (public.is_member(workspace_id));
create policy "projects_write" on public.projects for all using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));
create trigger projects_updated_at before update on public.projects for each row execute function public.set_updated_at();

alter table public.transactions add column if not exists project_id uuid references public.projects(id) on delete set null;
create index on public.transactions (workspace_id, project_id);

-- Las valoraciones ahora pueden ser de un proyecto (o de una cuenta de inversión)
alter table public.valuations alter column account_id drop not null;
alter table public.valuations add column if not exists project_id uuid references public.projects(id) on delete cascade;
alter table public.valuations drop constraint if exists valuations_account_id_date_key;
create unique index if not exists valuations_project_date on public.valuations (project_id, date) where project_id is not null;
create unique index if not exists valuations_account_date on public.valuations (account_id, date) where account_id is not null;
