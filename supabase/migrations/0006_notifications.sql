-- Mis Finanzas · notificaciones push
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Registro de avisos enviados (evita repetir el mismo aviso el mismo día)
create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,          -- statement_due | plan_due | budget_over | weekly_report | test
  ref text not null,           -- id de la tarjeta/plan/categoría, o la fecha del reporte
  sent_on date not null default (now() at time zone 'America/Guatemala')::date,
  payload jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, kind, ref, sent_on)
);
alter table public.notification_log enable row level security;
create policy "ver mis avisos" on public.notification_log for select using (user_id = auth.uid());

-- Zona horaria por espacio (para calcular "hoy" y la hora del reporte)
alter table public.workspaces add column if not exists timezone text not null default 'America/Guatemala';

-- Programa la revisión horaria. Se invoca una sola vez con la URL de la función y la llave del cron.
create or replace function public.setup_notify_cron(p_url text, p_key text)
returns text language plpgsql security definer set search_path = public as $$
declare jid bigint;
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'notify-hourly';
  select cron.schedule(
    'notify-hourly',
    '5 * * * *',
    format($f$select net.http_post(url := %L, headers := %L::jsonb, body := '{"source":"cron"}'::jsonb)$f$,
           p_url, json_build_object('Content-Type', 'application/json', 'x-cron-key', p_key)::text)
  ) into jid;
  return 'ok ' || jid;
end $$;
revoke all on function public.setup_notify_cron(text, text) from public, anon, authenticated;
