-- Mi Panel · módulos Hábitos, Comida y Estudio (misma base, mismo espacio)

create table public.study_topics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  icon text,
  color text,
  goal_minutes_week integer not null default 0,
  note text,
  sort integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  topic_id uuid not null references public.study_topics(id) on delete cascade,
  date date not null,
  minutes integer not null default 0,
  note text,
  source text not null default 'app',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.study_sessions (workspace_id, date);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  icon text,
  color text,
  kind text not null default 'check' check (kind in ('check','count','minutes')),
  target integer not null default 1,
  days integer[] not null default '{0,1,2,3,4,5,6}',
  time text,
  remind boolean not null default false,
  featured boolean not null default false,
  study_topic_id uuid references public.study_topics(id) on delete set null,
  aliases text[] not null default '{}',
  note text,
  sort integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  date date not null,
  value integer not null default 1,
  note text,
  source text not null default 'app',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.habit_logs (workspace_id, date);
create index on public.habit_logs (habit_id, date);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  date date not null,
  slot text not null default 'dinner' check (slot in ('breakfast','lunch','dinner','snack')),
  name text not null,
  note text,
  ready boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.meals (workspace_id, date);

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  qty text,
  checked boolean not null default false,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

do $$ declare t text; begin
  foreach t in array array['study_topics','study_sessions','habits','habit_logs','meals','shopping_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select using (public.is_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on public.%I for all using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id))', t || '_write', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;
