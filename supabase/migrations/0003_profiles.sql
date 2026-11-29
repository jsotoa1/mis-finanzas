-- Cuadra · perfil de usuario
-- Un perfil por usuario de auth. Se crea solo al registrarse y arranca su primer espacio.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  locale text not null default 'es-GT',
  currency text not null default 'GTQ',
  default_workspace_id uuid references public.workspaces(id) on delete set null,
  preferences jsonb not null default '{}'::jsonb,   -- tema, inicio de semana, avisos por defecto
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "mi perfil" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

-- Al registrarse: perfil + primer espacio con catálogos por defecto
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  -- bootstrap_workspace usa auth.uid(); aquí lo hacemos directo con new.id
  insert into public.workspaces (name, created_by) values ('Mis finanzas', new.id) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  insert into public.categories (workspace_id, name, kind, icon, sort) values
    (ws,'Vivienda','expense','home',1),(ws,'Deudas y cuotas','expense','receipt',2),(ws,'Súper','expense','cart',3),
    (ws,'Comida fuera','expense','burger',4),(ws,'Transporte','expense','gas',5),(ws,'Salud','expense','health',6),
    (ws,'Servicios','expense','wifi',7),(ws,'Casa','expense','tools',8),(ws,'Ocio','expense','toy',9),
    (ws,'Negocio','expense','briefcase',10),(ws,'Otros','expense','dots',11),
    (ws,'Salario','income','wallet',1),(ws,'Ventas','income','tag',2),(ws,'Otro ingreso','income','plus',3),
    (ws,'Fondo de emergencia','saving','shield',1),(ws,'Inversión','saving','chart',2);
  insert into public.accounts (workspace_id, name, type, icon, sort) values (ws,'Efectivo','cash','cash',1),(ws,'Banco','bank','bank',2);
  insert into public.reminder_rules (workspace_id, type, params, channels) values
    (ws,'statement_due','{"days_before":3}','{inapp,push}'),(ws,'plan_due','{"days_before":2}','{inapp,push}'),
    (ws,'budget_threshold','{"threshold":0.8}','{inapp}'),(ws,'weekly_report','{"weekday":0,"hour":19,"minute":30}','{push,email}');
  update public.profiles set default_workspace_id = ws where id = new.id;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Invitaciones (fase 3, tabla lista desde ya)
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role text not null default 'editor' check (role in ('editor','viewer')),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  invited_by uuid not null default auth.uid(),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.invitations enable row level security;
create policy "ver invitaciones de mi espacio" on public.invitations for select using (public.is_member(workspace_id));
create policy "dueño invita" on public.invitations for insert with check (
  exists (select 1 from public.workspace_members m where m.workspace_id = invitations.workspace_id and m.user_id = auth.uid() and m.role = 'owner'));
