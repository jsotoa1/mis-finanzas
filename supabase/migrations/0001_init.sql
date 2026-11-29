-- Cuadra · esquema inicial
-- Multiusuario por "espacio" (workspace). Todo cuelga de workspace_id y RLS
-- garantiza que cada usuario solo vea los espacios donde es miembro.

create extension if not exists pgcrypto;

-- ---------- utilidades ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- espacios y miembros ----------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default 'GTQ',
  locale text not null default 'es-GT',
  week_start smallint not null default 1,          -- 1 = lunes
  period_mode text not null default 'month'         -- 'month' | 'cycle'
    check (period_mode in ('month','cycle')),
  period_start_day smallint not null default 1      -- día de inicio si period_mode = 'cycle'
    check (period_start_day between 1 and 28),
  settings jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create or replace function public.is_member(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid()
  );
$$;

create or replace function public.can_edit(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role in ('owner','editor')
  );
$$;

-- ---------- catálogos ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  parent_id uuid references public.categories(id) on delete set null,
  name text not null,
  kind text not null check (kind in ('expense','income','saving')),
  icon text,
  color text,
  sort integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.categories (workspace_id, kind, sort);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  type text not null check (type in ('cash','bank','credit_card','loan','investment')),
  currency text not null default 'GTQ',
  icon text,
  color text,
  sort integer not null default 0,
  archived boolean not null default false,
  opening_balance_cents bigint not null default 0,
  -- credit_card: {cut_day, due_day, credit_limit_cents}
  -- loan: {principal_cents, rate_monthly, installments}
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.accounts (workspace_id, sort);

-- ---------- movimientos ----------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('expense','income','transfer')),
  date date not null,
  amount_cents bigint not null check (amount_cents > 0),
  currency text not null default 'GTQ',
  category_id uuid references public.categories(id) on delete set null,
  account_id uuid references public.accounts(id) on delete set null,      -- de dónde sale
  to_account_id uuid references public.accounts(id) on delete set null,   -- a dónde entra (transfer)
  note text,
  tags text[] not null default '{}',
  recurring_id uuid,
  plan_id uuid,                     -- cuota de un plan de pagos
  attachment_path text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.transactions (workspace_id, date desc);
create index on public.transactions (workspace_id, updated_at);

-- ---------- presupuestos (con vigencia) ----------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  amount_cents bigint not null default 0,
  effective_from date not null default date_trunc('month', now())::date,
  effective_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.budgets (workspace_id, category_id, effective_from);

-- ---------- estados de cuenta de tarjeta ----------
create table public.statements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  cut_date date not null,
  due_date date not null,
  total_due_cents bigint not null default 0,
  min_due_cents bigint not null default 0,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (account_id, cut_date)
);

-- ---------- planes de pago (cuotas, préstamos, lotes) ----------
create table public.payment_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  account_id uuid references public.accounts(id) on delete set null,   -- tarjeta o préstamo donde se paga
  category_id uuid references public.categories(id) on delete set null,
  installment_cents bigint not null,
  total_installments integer not null,
  paid_before integer not null default 0,          -- cuotas pagadas antes de usar la app
  first_due date not null,
  principal_cents bigint,                           -- opcional: capital financiado
  rate_monthly numeric(8,5),                        -- opcional: tasa mensual
  note text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- metas ----------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  target_cents bigint not null,
  account_id uuid references public.accounts(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  due_date date,
  note text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- recurrencias ----------
create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('expense','income','transfer')),
  amount_cents bigint not null,
  category_id uuid references public.categories(id) on delete set null,
  account_id uuid references public.accounts(id) on delete set null,
  to_account_id uuid references public.accounts(id) on delete set null,
  frequency text not null default 'monthly' check (frequency in ('weekly','biweekly','monthly','yearly')),
  day_of_month smallint,
  weekday smallint,
  next_date date not null,
  auto_create boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- reglas de aviso y suscripciones push ----------
create table public.reminder_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  type text not null check (type in ('statement_due','plan_due','budget_threshold','recurring_due','weekly_report','custom')),
  params jsonb not null default '{}'::jsonb,   -- {days_before:3} | {threshold:0.8} | {weekday:0,hour:19}
  channels text[] not null default '{inapp}',  -- inapp | push | email
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  device text,
  created_at timestamptz not null default now()
);

-- ---------- triggers updated_at ----------
do $$
declare t text;
begin
  foreach t in array array['workspaces','categories','accounts','transactions','budgets','statements','payment_plans','goals','recurring_rules','reminder_rules']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------- RLS ----------
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "ver mis espacios" on public.workspaces for select using (public.is_member(id));
create policy "crear espacio" on public.workspaces for insert with check (created_by = auth.uid());
create policy "editar mi espacio" on public.workspaces for update using (public.can_edit(id));
create policy "borrar mi espacio" on public.workspaces for delete using (
  exists (select 1 from public.workspace_members m where m.workspace_id = id and m.user_id = auth.uid() and m.role = 'owner'));

create policy "ver miembros" on public.workspace_members for select using (public.is_member(workspace_id));
create policy "dueño gestiona miembros" on public.workspace_members for all using (
  exists (select 1 from public.workspace_members m where m.workspace_id = workspace_members.workspace_id and m.user_id = auth.uid() and m.role = 'owner'))
  with check (
  exists (select 1 from public.workspace_members m where m.workspace_id = workspace_members.workspace_id and m.user_id = auth.uid() and m.role = 'owner'));

create policy "mis suscripciones" on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['categories','accounts','transactions','budgets','statements','payment_plans','goals','recurring_rules','reminder_rules']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s_select" on public.%I for select using (public.is_member(workspace_id))', t, t);
    execute format('create policy "%s_insert" on public.%I for insert with check (public.can_edit(workspace_id))', t, t);
    execute format('create policy "%s_update" on public.%I for update using (public.can_edit(workspace_id))', t, t);
    execute format('create policy "%s_delete" on public.%I for delete using (public.can_edit(workspace_id))', t, t);
  end loop;
end $$;

-- ---------- bootstrap: crear espacio con catálogos por defecto ----------
create or replace function public.bootstrap_workspace(p_name text default 'Mi espacio')
returns uuid language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  insert into public.workspaces (name, created_by) values (p_name, auth.uid()) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'owner');

  insert into public.categories (workspace_id, name, kind, icon, sort) values
    (ws,'Vivienda','expense','home',1),(ws,'Deudas y cuotas','expense','receipt',2),(ws,'Súper','expense','cart',3),
    (ws,'Comida fuera','expense','burger',4),(ws,'Transporte','expense','gas',5),(ws,'Salud','expense','health',6),
    (ws,'Servicios','expense','wifi',7),(ws,'Casa','expense','tools',8),(ws,'Ocio','expense','toy',9),
    (ws,'Negocio','expense','briefcase',10),(ws,'Otros','expense','dots',11),
    (ws,'Salario','income','wallet',1),(ws,'Ventas','income','tag',2),(ws,'Otro ingreso','income','plus',3),
    (ws,'Fondo de emergencia','saving','shield',1),(ws,'Inversión','saving','chart',2);

  insert into public.accounts (workspace_id, name, type, icon, sort) values
    (ws,'Efectivo','cash','cash',1),(ws,'Banco','bank','bank',2);

  insert into public.reminder_rules (workspace_id, type, params, channels) values
    (ws,'statement_due','{"days_before":3}','{inapp,push}'),
    (ws,'plan_due','{"days_before":2}','{inapp,push}'),
    (ws,'budget_threshold','{"threshold":0.8}','{inapp}'),
    (ws,'weekly_report','{"weekday":0,"hour":19,"minute":30}','{push,email}');
  return ws;
end $$;

grant execute on function public.bootstrap_workspace(text) to authenticated;
