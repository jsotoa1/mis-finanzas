-- Cuadra · inversiones: valor de una cuenta de inversión en una fecha
create table public.valuations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  date date not null,
  value_cents bigint not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (account_id, date)
);
create index on public.valuations (workspace_id, account_id, date desc);
alter table public.valuations enable row level security;
create policy "valuations_select" on public.valuations for select using (public.is_member(workspace_id));
create policy "valuations_write" on public.valuations for all using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));
create trigger valuations_updated_at before update on public.valuations for each row execute function public.set_updated_at();
